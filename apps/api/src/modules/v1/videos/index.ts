import type { AuditChange } from "@server/audit/record";
import type { Principal } from "@server/auth/principal";
import { videoInsights, videoTranscript } from "@server/ai/read";
import { RERUN_REFUSALS, scheduleVideoAi } from "@server/ai/schedule";
import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { inFolderScope, OUTSIDE_FOLDER_SCOPE } from "@server/auth/folder-scope";
import { canEditVideo, canManage, EDIT_VIDEO_FORBIDDEN } from "@server/auth/principal";
import { startIngest } from "@server/ingest/enqueue";
import { operation } from "@server/openapi/operation";
import { refuseOverStorageQuota } from "@server/usage/quota";
import { Elysia } from "elysia";

import { presentStaticRenditions } from "../media/presenter";
import { presentReplacement } from "../media/replace";
import { MediaService } from "../media/service";
import { resolveOrgLimits } from "../organization-limits/service";
import { resolveOrgDefaults } from "../organization-settings/service";
import { playbackTokenTtl } from "../playback/settings";
import { signPlaybackToken } from "../playback/token";
import { isUnderHold } from "../retention/service";
import { trackAccessibility } from "./accessibility-events";
import { videoAnalyticsController } from "./analytics";
import { callerFields } from "./caller-fields";
import { captionsController } from "./captions";
import { videoEditingController } from "./editing";
import { emitVideoEvent } from "./events";
import { parseMetadataFilter, parseTagFilter } from "./labels";
import { decodeListCursor } from "./list-cursor";
import { audioTrackItemController, videoMediaController } from "./media-routes";
import {
  AiRerunBody,
  AiRerunResponse,
  CreateVideoBody,
  CreateVideoResponse,
  ErrorResponse,
  InsightsResponse,
  ListVideosQuery,
  MultipartAbortBody,
  MultipartCompleteBody,
  MultipartInitBody,
  MultipartInitResponse,
  MultipartListPartsQuery,
  MultipartPartsResponse,
  MultipartSignQuery,
  MultipartSignResponse,
  VideoPlaybackTokenBody,
  PlaybackTokenResponse,
  RetryVideoResponse,
  StoryboardBackfillResponse,
  SuccessResponse,
  TranscriptResponse,
  UpdateVideoBody,
  VideoIdParam,
  VideoListResponse,
  VideoDetailResponse,
  VideoTagsResponse,
} from "./model";
import { moderationController } from "./moderation";
import { peopleOf } from "./people";
import { PlaybackIdService, playbackIdsController } from "./playback-ids";
import { presentVideo } from "./presenter";
import { mustStartPrivate, publishRefusal, REVIEW_REQUIRED } from "./publishing";
import { reviewController } from "./review";
import { VideoService } from "./service";
import { shareLinksController } from "./share-links";
import { SOURCE_DELETED_MESSAGE } from "./source-retention";
import { scheduleStoryboard } from "./storyboard";
import { deleteVideoPermanently } from "./trash";
import { refuseDeclaredSize } from "./upload-limits";
import { viewersController } from "./viewers";
import { videoWatermarkController } from "./watermark";

/** Why a storyboard backfill was refused, as the client sees it. */
const STORYBOARD_REFUSALS = {
  not_ready: "The video is not ready",
  trashed: "The video is in the trash",
  no_source: "The video's source file is no longer stored",
  source_deleted: SOURCE_DELETED_MESSAGE,
} as const;

interface AuditedVideo {
  id: string;
  orgId: string;
  title: string;
  visibility: string;
  folderId: string | null;
}

/** An audit entry about `video` (MKT-15). */
function videoChange(video: AuditedVideo, action: string, details?: Record<string, string | null>): AuditChange {
  return { orgId: video.orgId, action, targetType: "video", targetId: video.id, targetLabel: video.title, details };
}

/** Records the changes of a video update the audit log keeps: who may watch it, and where it lives. */
async function recordVideoChanges(
  principal: Principal,
  video: AuditedVideo,
  body: { visibility?: string; folderId?: string | null },
  request: Request,
): Promise<void> {
  if (body.visibility !== undefined && body.visibility !== video.visibility) {
    await recordAudit(
      principal,
      request,
      videoChange(video, "video.visibility_changed", { from: video.visibility, to: body.visibility }),
    );
  }
  if (body.folderId !== undefined && body.folderId !== video.folderId) {
    await recordAudit(
      principal,
      request,
      videoChange(video, "video.moved", { from: video.folderId, to: body.folderId }),
    );
  }
}

/** An upload its uploader started and never finished (they may discard it without a manager role). */
function isOwnDraft(video: { status: string; uploaderId: string | null }, userId: string | null): boolean {
  return video.status === "draft" && userId !== null && video.uploaderId === userId;
}

/**
 * Handles all operations on a single video (/:id and sub-routes).
 * Resolve is at the top level (not inside a .group() callback) to work
 * around an Elysia v1.4 bug where resolve hooks inside group callbacks
 * are silently skipped at runtime.
 */
const videoItemController = new Elysia({
  prefix: "/:id",
  name: "video-item-controller",
})
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  // Video ownership middleware at the top level — injects video into context
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoFor(params.id, principal);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  // Get video details, with the running transcode's progress
  .get(
    "/",
    async function getVideo({ video: { assets, ...video }, principal }) {
      const [presented, transcode, people, staticRenditions, replacement, forCaller] = await Promise.all([
        presentVideo(video, assets),
        VideoService.presentTranscode(video),
        peopleOf(video),
        presentStaticRenditions(video.id, video.playbackId),
        presentReplacement(video.id),
        callerFields(principal, [video]),
      ]);
      return {
        ...presented,
        ...transcode,
        ...people,
        ...forCaller(video),
        notifyWhenReady: principal.userId !== null && video.readyNotifyUserIds.includes(principal.userId),
        staticRenditions,
        replacement,
      };
    },
    {
      detail: operation("Videos", "Get a video", {
        description:
          "The video. While it is `processing`, `progress` is how far its transcode is, from 0 to 100, and `transcode` has each rendition's progress and the time left; both are null otherwise. A long video plays as soon as its first rendition is uploaded: `playbackUrl` is then set while it is still `processing`. `staticRenditions` lists its downloads (MP4, M4A), and `replacement` a new file on its way.",
      }),
      response: { 200: VideoDetailResponse, 404: ErrorResponse },
    },
  )

  // AI outputs: run status, summary, chapters, captions
  .get(
    "/insights",
    async function getVideoInsights({ video }) {
      return videoInsights(video.id);
    },
    {
      detail: operation("Videos", "Get a video's AI insights", {
        description:
          "Status of the AI run (transcript, captions, chapters, summary, search index) and what it produced. `status` is `disabled` when the server has no AI provider configured.",
      }),
      response: { 200: InsightsResponse, 404: ErrorResponse },
    },
  )

  // Full transcript with timed segments
  .get(
    "/transcript",
    async function getVideoTranscript({ video, status }) {
      const transcript = await videoTranscript(video.id);
      if (!transcript) return status(404, { error: "Transcript not found" });
      return transcript;
    },
    {
      detail: operation("Videos", "Get a video's transcript", {
        description:
          "The speech-to-text transcript, with segment start and end times in seconds. A video without one but with uploaded captions gets it from those (the default track, else the oldest), a segment per cue.",
      }),
      response: { 200: TranscriptResponse, 404: ErrorResponse },
    },
  )

  // Re-run the AI pipeline (replaces the previous outputs)
  .post(
    "/ai/rerun",
    async function rerunVideoAi({ video, body, status }) {
      const result = await scheduleVideoAi(video.id, {
        trigger: "request",
        stages: body?.stages,
        language: body?.language,
      });
      if (result.ok) return { status: "queued" as const, stages: result.stages };
      if (result.reason === "not_found") return status(404, { error: "Video not found" });
      return status(409, { error: RERUN_REFUSALS[result.reason] });
    },
    {
      detail: operation("Videos", "Re-run AI processing", {
        description:
          "Queues the transcript, captions, chapters, summary and search index again, replacing the previous ones. Pass `stages` to redo only some (`embed` re-indexes search without transcribing again) and `language` to transcribe as a given spoken language. Refused with 409 for a video whose AI is turned off (`aiEnabled: false`). Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      body: AiRerunBody,
      response: { 200: AiRerunResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
    },
  )

  // Backfill the scrub-preview storyboard of a video transcoded before storyboards existed
  .post(
    "/storyboard",
    async function backfillStoryboard({ video, status }) {
      const result = await scheduleStoryboard(video);
      if (result.ok) return { status: "queued" as const };
      if (result.reason === "unavailable") return status(503, { error: "Could not queue the storyboard" });
      return status(409, { error: STORYBOARD_REFUSALS[result.reason] });
    },
    {
      detail: operation("Videos", "Generate a storyboard", {
        description:
          "Queues a storyboard-only job that renders the scrub-preview storyboard from the kept source file, for videos transcoded before storyboards existed. Refused with 409 once the source retention policy deleted the source. The video stays ready and playable meanwhile; once done, playback metadata carries `storyboardUrl`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      response: {
        200: StoryboardBackfillResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        503: ErrorResponse,
      },
    },
  )

  // Transcode a failed video again from its kept source
  .post(
    "/retry",
    async function retryVideo({ video, status }) {
      const result = await VideoService.retry(video);
      if (!result.ok) return status(result.code, { error: result.error });
      return { status: "queued" as const, videoId: video.id };
    },
    {
      detail: operation("Videos", "Retry a failed video", {
        description:
          "Queues a `failed` video for transcoding again from the source file its upload kept, for a failure with a passing cause (a restart, a full disk, a storage outage). `failureReason` is cleared, and the video goes on to send `video.processing` and `video.ready` or `video.failed`. Refused with 409 when the video is not failed, is in the trash, or its source is gone (an aborted upload, or deleted by the source retention policy: replace the file instead). Needs an owner or admin role (API keys qualify), or the member who uploaded the video.",
      }),
      beforeHandle: function requireManagerOrUploader({ video, principal, status }) {
        return canManage(principal.role) || (principal.userId !== null && video.uploaderId === principal.userId)
          ? undefined
          : status(403, { error: "This action requires an owner or admin role" });
      },
      response: { 200: RetryVideoResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
    },
  )

  // Update metadata
  .patch(
    "/",
    async function updateVideo({ video, body, principal, request, status }) {
      // The schema's `minProperties` is not enforced once a field decodes (`scheduledAt` is a t.Date).
      if (Object.keys(body).length === 0) return status(400, { error: "Send at least one field to change" });
      if (body.folderId !== undefined && !inFolderScope(principal.folderIds, body.folderId)) {
        return status(400, { error: OUTSIDE_FOLDER_SCOPE });
      }
      const refusal = await publishRefusal(principal, video, body);
      if (refusal) return status(refusal.code, { error: refusal.error });
      const update = async () => VideoService.updateMetadata(video.id, principal.orgId, body);
      // Stating or clearing the audio description can complete a video's accessibility, or end it.
      const result = body.audioDescription === undefined ? await update() : await trackAccessibility(video.id, update);
      if (!result.ok) return status(400, { error: result.error });
      // Downloads follow the new setting on a ready video: missing ones are queued, unwanted ones deleted.
      if (body.mp4Support !== undefined) await MediaService.applyMp4Support(video, body.mp4Support);
      await emitVideoEvent("video.updated", video.id);
      if (result.published) await emitVideoEvent("video.published", video.id);
      await recordVideoChanges(principal, video, body, request);
      return { status: "updated", videoId: video.id };
    },
    {
      detail: operation("Videos", "Update a video", {
        description:
          "Change the title, description, visibility, folder, pin state, schedule, `tags`, `metadata`, `audioDescription`, `externalId`, `passthrough`, the AI settings (`aiEnabled`, `aiLanguage`), or the media settings (`mp4Support`, `maxResolution`, `encodingPreset`, `posterTime`). Making a video public switches its playback policy to `public`, drops its schedule and sends `video.published`. `scheduledAt` (a future time) publishes a private video then; null cancels it. In an organization with `requireReview` on, a member publishes or schedules only an approved video (403 otherwise). Changing `mp4Support` on a ready video makes the missing downloads from the kept source (`video.static_renditions.ready` follows) and deletes the ones no longer wanted; `maxResolution`, `encodingPreset` and `posterTime` apply the next time the video is transcoded or replaced. Sends `video.updated`. Owners, admins and API keys can change any video; a member only the videos they uploaded.",
      }),
      beforeHandle: function requireEditor({ video, principal, status }) {
        return canEditVideo(principal, video) ? undefined : status(403, { error: EDIT_VIDEO_FORBIDDEN });
      },
      body: UpdateVideoBody,
      response: { 200: SuccessResponse, 400: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  // Mint a playback token for `signed` playback (any org member)
  .post(
    "/playback-token",
    async function createPlaybackToken({ video, body, status }) {
      const lifetime = playbackTokenTtl(
        body?.ttlSeconds,
        (await resolveOrgDefaults(video.orgId)).playbackTokenTtlSeconds,
      );
      if (!lifetime.ok) return status(400, { error: lifetime.error });
      const playbackId = body?.playbackId ?? video.playbackId;
      if ((await PlaybackIdService.policyOf(video, playbackId)) === null) {
        return status(400, { error: "playbackId is not one of the video's playback IDs" });
      }
      const viewer = body?.viewerId;
      const { token, expiresAt } = await signPlaybackToken(
        playbackId,
        lifetime.ttlSeconds,
        new Date(),
        viewer === undefined ? {} : { viewer },
      );
      return { token, expiresAt: expiresAt.toISOString() };
    },
    {
      detail: operation("Videos", "Create a playback token", {
        description:
          "Mint a short-lived JWT for playing a `signed` (private) video. Pass it as `?token=` on every playback URL. The lifetime defaults to the organization's `playbackTokenTtlSeconds` setting (else the server's `PLAYBACK_TOKEN_DEFAULT_TTL_SECONDS`, one hour) and is at most the server's `PLAYBACK_TOKEN_MAX_TTL_SECONDS` (seven days unless changed). Pass `playbackId` to mint it for one of the video's extra playback IDs instead of its own. To list and revoke what you hand out, create a share link instead. With `viewerId` the token names the viewer: the player records their progress and resumes it (see `GET /v1/videos/:id/viewers`).",
      }),
      body: VideoPlaybackTokenBody,
      response: { 200: PlaybackTokenResponse, 400: ErrorResponse, 404: ErrorResponse },
    },
  )

  // Move to trash (soft delete). Restorable until the purge job runs.
  .delete(
    "/",
    async ({ video, principal, request }) => {
      if (await VideoService.moveToTrash(video.id, principal.orgId)) {
        await emitVideoEvent("video.trashed", video.id);
        await recordAudit(principal, request, videoChange(video, "video.trashed"));
      }
      return { status: "deleted", videoId: video.id };
    },
    {
      detail: operation("Videos", "Move a video to the trash", {
        description:
          "Soft delete: the video stops playing and can be restored until the trash is purged. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      response: { 200: SuccessResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  // Restore from trash
  .post(
    "/restore",
    async ({ video, principal, request }) => {
      if (await VideoService.restoreFromTrash(video.id, principal.orgId)) {
        await emitVideoEvent("video.restored", video.id);
        await recordAudit(principal, request, videoChange(video, "video.restored"));
      }
      return { status: "restored", videoId: video.id };
    },
    {
      detail: operation("Videos", "Restore a video from the trash", {
        description:
          "Brings a trashed video back unchanged. Needs an owner or admin role (API keys qualify), like trashing.",
      }),
      requireManager: true,
      response: { 200: SuccessResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  // Permanently delete: removes the row and every stored object
  .delete(
    "/permanent",
    async ({ video, principal, request, status }) => {
      if (await isUnderHold(video)) {
        return status(409, { error: "This video is under a legal hold and cannot be deleted for good" });
      }
      await deleteVideoPermanently(video);
      await recordAudit(principal, request, videoChange(video, "video.deleted"));
      return { status: "deleted_permanently", videoId: video.id };
    },
    {
      detail: operation("Videos", "Permanently delete a video", {
        description:
          "Removes the video and every stored file. Cannot be undone. Needs an owner or admin role (API keys qualify); anyone may discard their own draft, an upload they started and never finished. A video under a legal hold, its own or its organization's, is refused with 409.",
      }),
      beforeHandle: function requireManagerOrOwnDraft({ video, principal, status }) {
        return canManage(principal.role) || isOwnDraft(video, principal.userId)
          ? undefined
          : status(403, { error: "This action requires an owner or admin role" });
      },
      response: { 200: SuccessResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
    },
  )

  // Multipart upload operations
  .group("/multipart", (app) =>
    app
      // Initialize multipart upload
      .post(
        "/init",
        async function initUpload({ video, body, status }) {
          // Uploading only makes sense for a draft; once queued the source file is the transcoder's.
          const limits = await resolveOrgLimits(video.orgId);
          const refusal =
            VideoService.requireDraft(video) ??
            refuseDeclaredSize(body.size, limits.maxUploadBytes) ??
            (await refuseOverStorageQuota(video.orgId, body.size, limits));
          if (refusal) return status(refusal.code, { error: refusal.error });
          return await VideoService.initMultipart(video, body.contentType);
        },
        {
          detail: operation("Videos", "Start a multipart upload", {
            description:
              "Begins an S3 multipart upload of the video file. Then upload each part to a URL from `sign-part` and finish with `complete`. Files over the server's upload limit (`UPLOAD_MAX_BYTES`) are refused with 413: at once when you send `size`, otherwise at `complete`. So is an upload that would take the organization past its storage quota.",
          }),
          body: MultipartInitBody,
          response: { 200: MultipartInitResponse, 400: ErrorResponse, 409: ErrorResponse, 413: ErrorResponse },
        },
      )

      // Get presigned URL for part
      .get(
        "/sign-part",
        async function signUploadPart({ video, query, status }) {
          const signed = await VideoService.signPart(video, query.uploadId, query.partNumber);
          if (!signed.ok) return status(signed.code, { error: signed.error });
          return { url: signed.url, headers: signed.headers };
        },
        {
          detail: operation("Videos", "Get a presigned URL for an upload part", {
            description:
              "PUT the part's bytes to `url` with `headers`: storage refuses a part sent with another content type than the one `init` started the upload with.",
          }),
          query: MultipartSignQuery,
          response: { 200: MultipartSignResponse, 400: ErrorResponse, 409: ErrorResponse },
        },
      )

      // Complete multipart upload
      .post(
        "/complete",
        async function completeUpload({ video, body, status }) {
          const result = await VideoService.completeMultipart(video, body.uploadId, body.parts);
          if (!result.ok) return status(result.code, { error: result.error });
          return { status: "success", videoId: video.id };
        },
        {
          detail: operation("Videos", "Complete a multipart upload", {
            description:
              "Stitches the uploaded parts together and queues the video for transcoding. A file over the server's upload limit is deleted and refused with 413; the video stays a draft.",
          }),
          body: MultipartCompleteBody,
          response: { 200: SuccessResponse, 400: ErrorResponse, 409: ErrorResponse, 413: ErrorResponse },
        },
      )

      // List uploaded parts
      .get(
        "/list-parts",
        async function listUploadParts({ video, query, status }) {
          const refusal = VideoService.requireDraft(video);
          if (refusal) return status(refusal.code, { error: refusal.error });
          return await VideoService.listParts(video, query.uploadId);
        },
        {
          detail: operation("Videos", "List uploaded parts", {
            description: "Lists the parts already uploaded, so an interrupted upload can resume.",
          }),
          query: MultipartListPartsQuery,
          response: { 200: MultipartPartsResponse, 400: ErrorResponse, 409: ErrorResponse },
        },
      )

      // Abort multipart upload
      .delete(
        "/abort",
        async function abortUpload({ video, body, status }) {
          const result = await VideoService.abortMultipart(video, body.uploadId);
          if (!result.ok) return status(result.code, { error: result.error });
          return { status: "success", videoId: video.id };
        },
        {
          detail: operation("Videos", "Abort a multipart upload"),
          body: MultipartAbortBody,
          response: { 200: SuccessResponse, 400: ErrorResponse, 409: ErrorResponse },
        },
      ),
  );

/**
 * Video Controller: collection-level routes (/videos, /videos/*)
 * and mounts the item controller for single-video operations.
 */
export const videoController = new Elysia({
  prefix: "/videos",
  name: "video-controller",
})
  .use(accessControl)
  .guard({ principal: true })

  // List videos (filters; page or cursor paging)
  .get(
    "/",
    async ({ query, principal, request, status }) => {
      const cursor = query.cursor === undefined ? undefined : decodeListCursor(query.cursor);
      if (cursor === null) return status(400, { error: "Invalid cursor" });
      // `metadata[key]=value` pairs are not part of the query schema: their keys are the caller's own.
      const metadata = parseMetadataFilter(new URL(request.url).searchParams);
      if (!metadata.ok) return status(400, { error: metadata.error });
      const page = query.page ?? 1;
      const limit = query.limit ?? 10;
      const { videos, total, storedBytes, nextCursor } = await VideoService.listByOrg(principal, {
        page,
        limit,
        cursor,
        trashed: query.trashed ?? false,
        status: query.status,
        folderId: query.folderId,
        folderIds: principal.folderIds,
        externalId: query.externalId,
        q: query.q?.trim() || undefined,
        title: query.title?.trim() || undefined,
        type: query.type,
        createdAfter: query.createdAfter === undefined ? undefined : new Date(query.createdAfter),
        createdBefore: query.createdBefore === undefined ? undefined : new Date(query.createdBefore),
        tags: parseTagFilter(query.tag),
        metadata: metadata.value,
        captions: query.captions,
        accessibility: query.accessibility,
        audioDescription: query.audioDescription,
        review: query.review,
        scheduled: query.scheduled,
        takenDown: query.takenDown,
      });
      return { page, limit, total, storedBytes, nextCursor, videos };
    },
    {
      detail: operation("Videos", "List videos", {
        description:
          "Newest first. Search titles, IDs and tags with `q`, or titles alone with `title`. Filter by `status`, `folderId`, `externalId`, `type` (`on-demand`, `live`), `createdAfter` and `createdBefore` (both exclusive), `tag` (comma-separated; every tag must match), `metadata[key]=value` (repeat for more keys; every pair must match), `captions` (`none`, `auto`, `reviewed`), `accessibility` (`complete`, `incomplete`), `audioDescription` (`not_stated`, `not_needed`, `included`), `review`, `scheduled=true` and `takenDown`. Page with `page`, or pass the previous response's `nextCursor` as `cursor`. Pass `trashed=true` to list the trash instead.",
      }),
      query: ListVideosQuery,
      response: { 200: VideoListResponse, 400: ErrorResponse },
    },
  )

  // The organization's tags, most used first (filters and autocomplete)
  .get(
    "/tags",
    async function listVideoTags({ principal }) {
      return { tags: await VideoService.tagCounts(principal.orgId, principal.folderIds) };
    },
    {
      detail: operation("Videos", "List the tags in use", {
        description: "Every tag on the organization's videos (outside the trash), most used first, with its count.",
      }),
      response: { 200: VideoTagsResponse },
    },
  )

  // Create draft video
  .post(
    "/",
    async ({ body, principal, status }) => {
      // A member's video in an organization that reviews videos starts private, whatever the defaults say.
      const reviewFirst = await mustStartPrivate(principal);
      if (reviewFirst && body.visibility === "public") return status(403, { error: REVIEW_REQUIRED });
      const { input, ...requested } = body;
      const settings = reviewFirst ? { ...requested, visibility: "private" as const } : requested;
      if (input && "videoId" in input) {
        if (body.filename !== undefined) return status(400, { error: "Send either filename or input, not both" });
        const clip = await MediaService.createClip(
          principal.userId,
          principal.orgId,
          { ...settings, input },
          principal.folderIds,
        );
        if (!clip.ok) return status(clip.code, { error: clip.error });
        await emitVideoEvent("video.created", clip.video.id);
        return { status: "created", data: clip.video };
      }
      const result = await VideoService.createDraft(
        principal.userId,
        principal.orgId,
        { ...settings, input },
        principal.folderIds,
      );
      if (!result.ok) return status(400, { error: result.error });
      await emitVideoEvent("video.created", result.video.id);
      if (input) await startIngest({ videoId: result.video.id, orgId: principal.orgId, url: input.url });
      return { status: "created", data: result.video };
    },
    {
      detail: operation("Videos", "Create a video", {
        description:
          'Creates a draft video and sends `video.created`. With `filename`, upload the file with the multipart routes to start processing; an audio file makes an audio-only video. With `input.url` instead, the API fetches the file: the video stays `draft` while fetching, then is queued like an upload, or becomes `failed` with `failureReason` "Could not fetch the source URL" and sends `video.failed`. With `input: { videoId, start, end }`, the video is a clip of another ready video of the organization: it is cut on the server from that video\'s kept source and queued at once (404 when that video is not found, 409 when it is not ready or its source was deleted). Send an `Idempotency-Key` header to make retries safe: the same key and body within 24 hours returns the first response.',
      }),
      idempotent: true,
      body: CreateVideoBody,
      response: {
        200: CreateVideoResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        422: ErrorResponse,
      },
    },
  )

  // Single-video operations (mounted as a separate plugin to avoid
  // Elysia v1.4 bug where .resolve() inside .group() callbacks is skipped)
  .use(videoItemController)

  // Caption tracks: /:id/captions and /:id/captions/:language
  .use(captionsController)

  // Poster image, chapters, summary, ready email and job log
  .use(videoEditingController)

  // Audio tracks and file replacement: /:id/audio-tracks, /:id/replace, /:id/replacement
  .use(videoMediaController)
  .use(audioTrackItemController)
  // Review before publishing: /:id/review
  .use(reviewController)
  .use(viewersController)
  .use(moderationController)

  // Extra playback IDs: /:id/playback-ids and /:id/playback-ids/:playbackId
  .use(playbackIdsController)

  // Share links: /:id/share-links and /:id/share-links/:linkId
  .use(shareLinksController)

  // Watermark chosen before transcoding: /:id/watermark
  .use(videoWatermarkController)

  // Viewer analytics: /:id/analytics
  .use(videoAnalyticsController);
