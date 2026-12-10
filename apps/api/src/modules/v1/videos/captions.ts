import type { CaptionTrack } from "@server/captions/store";
import { scheduleCaptionTranslation } from "@server/ai/schedule";
import { accessControl } from "@server/auth";
import { deleteCaptionTrack, listCaptionTracks, saveCaptionTrack, updateCaptionTrack } from "@server/captions/store";
import { checkWebVtt } from "@server/captions/webvtt";
import { objectStorage } from "@server/lib/object-storage";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  CaptionTrackListResponse,
  CaptionTrackParams,
  CaptionTrackResponse,
  DeleteCaptionsResponse,
  ErrorResponse,
  TranslateCaptionsBody,
  TranslateCaptionsResponse,
  UpdateCaptionsBody,
  UploadCaptionsBody,
  VideoIdParam,
} from "./model";
import { VideoService } from "./service";

/** Why a translation request was refused, as the client sees it. */
const TRANSLATE_REFUSALS = {
  disabled: "AI translation is not configured on this server",
  not_ready: "The video is not ready",
  no_captions: "The video has no captions to translate",
  running: "An AI run is already in progress",
  nothing_to_translate: "Every language asked for is the source's own or has uploaded captions",
} as const;

/** The public shape of a track: the storage key becomes a presigned URL. */
async function presentTrack(track: CaptionTrack) {
  return {
    language: track.language,
    label: track.label,
    source: track.source,
    kind: track.kind,
    default: track.isDefault,
    forced: track.forced,
    url: await objectStorage().signedGetUrl(track.storageKey),
    createdAt: track.createdAt,
    updatedAt: track.updatedAt,
  };
}

/** `/videos/:id/captions`: list the tracks, upload one. */
const captionListController = new Elysia({ prefix: "/:id/captions", name: "caption-list-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .get(
    "/",
    async function listVideoCaptions({ video }) {
      const tracks = await listCaptionTracks(video.id);
      return { captions: await Promise.all(tracks.map(async (track) => presentTrack(track))) };
    },
    {
      detail: operation("Videos", "List caption tracks", {
        description:
          "Every caption track of the video, oldest first: generated from the transcript, translated, or uploaded. Each `url` is a presigned WebVTT URL.",
      }),
      response: { 200: CaptionTrackListResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/",
    async function uploadVideoCaptions({ video, body, status }) {
      if (video.deletedAt) return status(409, { error: "The video is in the trash" });
      const checked = checkWebVtt(body.vtt);
      if (!checked.ok) return status(400, { error: checked.error });

      const track = await saveCaptionTrack({
        orgId: video.orgId,
        videoId: video.id,
        language: body.language,
        label: body.label,
        source: "uploaded",
        vtt: checked.vtt,
      });
      // An uploaded track always replaces whatever is there.
      if (!track) throw new Error(`Uploaded captions for ${video.id} were not stored`);
      return presentTrack(track);
    },
    {
      detail: operation("Videos", "Upload a caption track", {
        description:
          "Adds your own WebVTT captions (at most 1 MB) in a language, replacing the video's track in that language. Machine-made tracks never replace an uploaded one. Sends `video.captions.ready`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      body: UploadCaptionsBody,
      response: {
        200: CaptionTrackResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  .post(
    "/translate",
    async function translateVideoCaptions({ video, body, status }) {
      const result = await scheduleCaptionTranslation(video.id, body.languages);
      if (result.ok) return { status: "queued" as const, languages: result.languages };
      if (result.reason === "not_found") return status(404, { error: "Video not found" });
      if (result.reason === "nothing_to_translate") return status(400, { error: TRANSLATE_REFUSALS[result.reason] });
      return status(409, { error: TRANSLATE_REFUSALS[result.reason] });
    },
    {
      detail: operation("Videos", "Translate the captions", {
        description:
          "Queues AI translations of the video's captions (the track in the transcript's language, else the oldest track that is not itself a translation) into each language. Every cue keeps its timing. Each finished language becomes a `translated` track, replacing an earlier translation, and sends `video.captions.ready`; a language with uploaded captions is left alone. Progress shows as `translate` stages in the insights. Needs an LLM configured and an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      body: TranslateCaptionsBody,
      response: {
        200: TranslateCaptionsResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  );

/** `/videos/:id/captions/:language`: remove one track. */
const captionTrackController = new Elysia({ prefix: "/:id/captions/:language", name: "caption-track-controller" })
  .use(accessControl)
  .guard({ principal: true, params: CaptionTrackParams })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .patch(
    "/",
    async function updateVideoCaptions({ video, params, body, status }) {
      const settings = {
        ...(body.label === undefined ? {} : { label: body.label }),
        ...(body.kind === undefined ? {} : { kind: body.kind }),
        ...(body.default === undefined ? {} : { isDefault: body.default }),
        ...(body.forced === undefined ? {} : { forced: body.forced }),
      };
      // An empty body can reach the handler without a JSON content type, which skips minProperties.
      if (Object.keys(settings).length === 0) {
        return status(400, { error: "Send at least one of label, kind, default or forced" });
      }
      const track = await updateCaptionTrack(video.id, params.language, settings);
      if (!track) return status(404, { error: "Caption track not found" });
      return presentTrack(track);
    },
    {
      detail: operation("Videos", "Update a caption track", {
        description:
          "Changes how players treat the track: its `label`, its `kind` (`subtitles`, or `captions` for SDH), whether it is the `default` (shown without the viewer turning captions on; one per video, so `true` clears it on the others) and whether it is `forced`. The master playlist says so with `DEFAULT`, `FORCED` and `CHARACTERISTICS`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      body: UpdateCaptionsBody,
      response: { 200: CaptionTrackResponse, 400: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/",
    async function deleteVideoCaptions({ video, params, status }) {
      if (!(await deleteCaptionTrack(video.id, params.language))) {
        return status(404, { error: "Caption track not found" });
      }
      return { status: "deleted" as const, language: params.language };
    },
    {
      detail: operation("Videos", "Delete a caption track", {
        description:
          "Removes the video's caption track in that language and its file. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      response: { 200: DeleteCaptionsResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );

/** Caption tracks of one video. Mounted on the video controller. */
export const captionsController = new Elysia({ name: "captions-controller" })
  .use(captionListController)
  .use(captionTrackController);
