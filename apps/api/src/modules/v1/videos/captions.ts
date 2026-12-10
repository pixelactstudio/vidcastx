import type { CaptionTrack } from "@server/captions/store";
import { scheduleCaptionTranslation } from "@server/ai/schedule";
import { accessControl } from "@server/auth";
import { checkCues, cuesFromWebVtt, srtFromCues, webVttFromCues, webVttFromSrt } from "@server/captions/cues";
import {
  deleteCaptionTrack,
  listCaptionTracks,
  readCaptionTrack,
  saveCaptionTrack,
  updateCaptionTrack,
} from "@server/captions/store";
import { checkWebVtt } from "@server/captions/webvtt";
import { objectStorage } from "@server/lib/object-storage";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import {
  CaptionCuesResponse,
  CaptionFileQuery,
  CaptionTrackListResponse,
  CaptionTrackParams,
  CaptionTrackResponse,
  DeleteCaptionsResponse,
  ErrorResponse,
  SaveCaptionCuesBody,
  TranslateCaptionsBody,
  TranslateCaptionsResponse,
  UpdateCaptionsBody,
  UploadCaptionsBody,
  VideoIdParam,
} from "./model";
import { VideoService } from "./service";

/** Why a translation request was refused, as the client sees it. */
export const TRANSLATE_REFUSALS = {
  disabled: "AI translation is not configured on this server",
  not_ready: "The video is not ready",
  opted_out: "AI is turned off for this video",
  org_disabled: "AI is turned off in this organization's settings",
  no_captions: "The video has no captions to translate",
  running: "An AI run is already in progress",
  nothing_to_translate: "Every language asked for is the source's own or has uploaded captions",
  over_limit: "The organization has reached its monthly AI limit",
} as const;

/** The public shape of a track: the storage key becomes a presigned URL. */
export async function presentTrack(track: CaptionTrack) {
  return {
    language: track.language,
    label: track.label,
    source: track.source,
    kind: track.kind,
    default: track.isDefault,
    forced: track.forced,
    reviewed: track.reviewedAt !== null,
    reviewedAt: track.reviewedAt,
    reviewedBy: track.reviewedBy,
    url: await objectStorage().signedGetUrl(track.storageKey),
    createdAt: track.createdAt,
    updatedAt: track.updatedAt,
  };
}

/** An upload's file as checked WebVTT: `vtt` as sent, or `srt` converted. Exactly one of them. */
function uploadedCaptions(body: { vtt?: string | undefined; srt?: string | undefined }) {
  if (body.vtt !== undefined && body.srt !== undefined)
    return { ok: false as const, error: "Send vtt or srt, not both" };
  if (body.srt !== undefined) return webVttFromSrt(body.srt);
  if (body.vtt === undefined) return { ok: false as const, error: "Send the captions as vtt or srt" };
  return checkWebVtt(body.vtt);
}

/** A file name for a downloaded track: the video ID and the language. */
function captionFileName(videoId: string, language: string, format: "vtt" | "srt"): string {
  return `${videoId}.${language}.${format}`;
}

/** `/videos/:id/captions`: list the tracks, upload one. */
const captionListController = new Elysia({ prefix: "/:id/captions", name: "caption-list-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoFor(params.id, principal);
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
    async function uploadVideoCaptions({ video, body, principal, status }) {
      if (video.deletedAt) return status(409, { error: "The video is in the trash" });
      const checked = uploadedCaptions(body);
      if (!checked.ok) return status(400, { error: checked.error });

      const track = await saveCaptionTrack({
        orgId: video.orgId,
        videoId: video.id,
        language: body.language,
        label: body.label,
        source: "uploaded",
        vtt: checked.vtt,
        reviewed: body.reviewed,
        reviewedBy: principal.userId,
      });
      // An uploaded track always replaces whatever is there.
      if (!track) throw new Error(`Uploaded captions for ${video.id} were not stored`);
      return presentTrack(track);
    },
    {
      detail: operation("Videos", "Upload a caption track", {
        description:
          "Adds your own captions in a language, as WebVTT (`vtt`) or SubRip (`srt`, stored as WebVTT), at most 1 MB, replacing the video's track in that language. Machine-made tracks never replace an uploaded one. The track counts as reviewed unless you send `reviewed: false`. Sends `video.captions.ready`. Needs an owner or admin role (API keys qualify).",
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
    const video = await VideoService.getVideoFor(params.id, principal);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .patch(
    "/",
    async function updateVideoCaptions({ video, params, body, principal, status }) {
      const settings = {
        ...(body.label === undefined ? {} : { label: body.label }),
        ...(body.kind === undefined ? {} : { kind: body.kind }),
        ...(body.default === undefined ? {} : { isDefault: body.default }),
        ...(body.forced === undefined ? {} : { forced: body.forced }),
        ...(body.reviewed === undefined ? {} : { reviewed: body.reviewed }),
      };
      const track = await updateCaptionTrack(video.id, params.language, settings, principal.userId);
      if (!track) return status(404, { error: "Caption track not found" });
      return presentTrack(track);
    },
    {
      detail: operation("Videos", "Update a caption track", {
        description:
          "Changes how players treat the track: its `label`, its `kind` (`subtitles`, or `captions` for SDH), whether it is the `default` (shown without the viewer turning captions on; one per video, so `true` clears it on the others) and whether it is `forced`. The master playlist says so with `DEFAULT`, `FORCED` and `CHARACTERISTICS`. `reviewed` marks the track checked by a person, or not. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      body: UpdateCaptionsBody,
      response: { 200: CaptionTrackResponse, 400: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .get(
    "/cues",
    async function getVideoCaptionCues({ video, params, status }) {
      const found = await readCaptionTrack(video.id, params.language);
      if (!found) return status(404, { error: "Caption track not found" });
      return { language: found.track.language, label: found.track.label, cues: cuesFromWebVtt(found.vtt) };
    },
    {
      detail: operation("Videos", "Get a caption track's cues", {
        description:
          "The track's cues with their start and end in seconds, for an editor. Cue settings (position, alignment) come back as `settings`.",
      }),
      response: { 200: CaptionCuesResponse, 404: ErrorResponse },
    },
  )

  .put(
    "/cues",
    async function saveVideoCaptionCues({ video, params, body, principal, status }) {
      if (video.deletedAt) return status(409, { error: "The video is in the trash" });
      const checked = checkCues(body.cues);
      if (!checked.ok) return status(400, { error: checked.error });
      const existing = (await listCaptionTracks(video.id)).find((track) => track.language === params.language);
      const track = await saveCaptionTrack({
        orgId: video.orgId,
        videoId: video.id,
        language: params.language,
        label: body.label ?? existing?.label,
        source: "uploaded",
        vtt: webVttFromCues(checked.cues),
        reviewed: body.reviewed,
        reviewedBy: principal.userId,
      });
      if (!track) throw new Error(`Edited captions for ${video.id} were not stored`);
      return presentTrack(track);
    },
    {
      detail: operation("Videos", "Save a caption track's cues", {
        description:
          "Replaces the track's cues with these (the caption editor's save), creating the track when the language has none. The track becomes `uploaded`, so AI runs never overwrite the edit, keeps its label, kind, default and forced settings, and counts as reviewed unless you send `reviewed: false`. Sends `video.captions.ready`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      body: SaveCaptionCuesBody,
      response: {
        200: CaptionTrackResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  .get(
    "/file",
    async function downloadVideoCaptions({ video, params, query, set, status }) {
      const found = await readCaptionTrack(video.id, params.language);
      if (!found) return status(404, { error: "Caption track not found" });
      const format = query.format ?? "vtt";
      set.headers["content-type"] =
        format === "srt" ? "application/x-subrip; charset=utf-8" : "text/vtt; charset=utf-8";
      set.headers["content-disposition"] =
        `attachment; filename="${captionFileName(video.id, params.language, format)}"`;
      set.headers["cache-control"] = "private, no-store";
      return format === "srt" ? srtFromCues(cuesFromWebVtt(found.vtt)) : found.vtt;
    },
    {
      detail: operation("Videos", "Download a caption track", {
        description:
          "The track as a file: WebVTT by default, or SubRip with `format=srt` (cue settings have no SRT form and are left out).",
      }),
      query: CaptionFileQuery,
      response: {
        200: t.String({ description: "The caption file" }),
        404: ErrorResponse,
      },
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
