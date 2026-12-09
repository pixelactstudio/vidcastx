import type { CaptionTrack } from "@server/captions/store";
import { accessControl } from "@server/auth";
import { deleteCaptionTrack, listCaptionTracks, saveCaptionTrack } from "@server/captions/store";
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
  UploadCaptionsBody,
  VideoIdParam,
} from "./model";
import { VideoService } from "./service";

/** The public shape of a track: the storage key becomes a presigned URL. */
async function presentTrack(track: CaptionTrack) {
  return {
    language: track.language,
    label: track.label,
    source: track.source,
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
