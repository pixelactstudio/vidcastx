import { accessControl } from "@server/auth";
import { canEditVideo, EDIT_VIDEO_FORBIDDEN } from "@server/auth/principal";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { MediaService } from "../media/service";
import {
  AudioTrackListResponse,
  AudioTrackParams,
  AudioTrackStatusResponse,
  CreateAudioTrackBody,
  CreateAudioTrackResponse,
  ErrorResponse,
  ReplaceVideoBody,
  ReplaceVideoResponse,
  SuccessResponse,
  UpdateAudioTrackBody,
  VideoIdParam,
} from "./model";
import { VideoService } from "./service";

/**
 * `/videos/:id/audio-tracks`, `/videos/:id/replace` and
 * `/videos/:id/replacement`: alternate audio (MKT-09) and file replacement
 * (MKT-44). Its own plugin, like the captions routes, so the video is
 * resolved at the top level.
 */
export const videoMediaController = new Elysia({ prefix: "/:id", name: "video-media-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .get(
    "/audio-tracks",
    async function listVideoAudioTracks({ video }) {
      return { audioTracks: await MediaService.listAudioTracks(video.id) };
    },
    {
      detail: operation("Videos", "List audio tracks", {
        description:
          "The audio tracks viewers can pick in the player: every track of the uploaded file (the first is `main`), then the uploaded ones. A track tagged as an audio description in the file has role `description`.",
      }),
      response: { 200: AudioTrackListResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/audio-tracks",
    async function createVideoAudioTrack({ video, body, status }) {
      const result = await MediaService.createAudioTrack(video, body);
      if (!result.ok) return status(result.code, { error: result.error });
      return { audioTrack: result.track, upload: result.upload };
    },
    {
      detail: operation("Videos", "Add an audio track", {
        description:
          "Starts an uploaded audio track: another language, a dub, commentary, or an audio description (`role: description`). PUT the file to `upload.url` with `upload.headers`, then call `POST /v1/videos/{id}/audio-tracks/{trackId}/complete`. The transcoder packages it as an HLS audio rendition; it shows in the player's audio menu once `ready`. Only a ready video with a picture takes one, and not an encrypted video. Owners, admins and API keys can add tracks to any video; a member only to the videos they uploaded.",
      }),
      beforeHandle: function requireEditor({ video, principal, status }) {
        return canEditVideo(principal, video) ? undefined : status(403, { error: EDIT_VIDEO_FORBIDDEN });
      },
      body: CreateAudioTrackBody,
      response: {
        200: CreateAudioTrackResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        413: ErrorResponse,
      },
    },
  )

  .post(
    "/replace",
    async function replaceVideoFile({ video, body, status }) {
      const result = await MediaService.startReplacement(video, body.filename);
      if (!result.ok) return status(result.code, { error: result.error });
      return { replacementId: result.replacement.id, status: "draft" as const };
    },
    {
      detail: operation("Videos", "Replace a video's file", {
        description:
          "Starts replacing the file of a ready or failed video. Upload the new file with the multipart routes on `replacementId`; it is transcoded like any upload. The video keeps playing its current file until the new one is ready, then switches to it: the id, playback ID, title, links, uploaded audio tracks and captions stay, the old renditions and source are deleted, and `video.ready` is sent again. While it is pending, `replacement` in the video's detail shows how it is going. A pending replacement no worker has started is discarded for the new one.",
      }),
      beforeHandle: function requireEditor({ video, principal, status }) {
        return canEditVideo(principal, video) ? undefined : status(403, { error: EDIT_VIDEO_FORBIDDEN });
      },
      body: ReplaceVideoBody,
      response: {
        200: ReplaceVideoResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  .delete(
    "/replacement",
    async function cancelVideoReplacement({ video }) {
      await MediaService.cancelReplacement(video);
      return { status: "cancelled", videoId: video.id };
    },
    {
      detail: operation("Videos", "Cancel a file replacement", {
        description:
          "Discards a pending replacement that no worker has started (a draft, a queued or a failed one). The video keeps its current file.",
      }),
      beforeHandle: function requireEditor({ video, principal, status }) {
        return canEditVideo(principal, video) ? undefined : status(403, { error: EDIT_VIDEO_FORBIDDEN });
      },
      response: { 200: SuccessResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );

/**
 * `/videos/:id/audio-tracks/:trackId`: finish, update or delete one uploaded
 * audio track. Its own plugin, so the guard validates both path parameters.
 */
export const audioTrackItemController = new Elysia({
  prefix: "/:id/audio-tracks/:trackId",
  name: "audio-track-item-controller",
})
  .use(accessControl)
  .guard({ principal: true, params: AudioTrackParams })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .post(
    "/complete",
    async function completeVideoAudioTrack({ video, params, status }) {
      const result = await MediaService.completeAudioTrack(video, params.trackId);
      if (!result.ok) return status(result.code, { error: result.error });
      return { status: "preparing", audioTrackId: params.trackId };
    },
    {
      detail: operation("Videos", "Finish an audio track upload", {
        description:
          "The file is uploaded: the track becomes `preparing` and is queued for packaging. A file over the upload limit is deleted and refused with 413.",
      }),
      beforeHandle: function requireEditor({ video, principal, status }) {
        return canEditVideo(principal, video) ? undefined : status(403, { error: EDIT_VIDEO_FORBIDDEN });
      },
      response: {
        200: AudioTrackStatusResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        413: ErrorResponse,
        503: ErrorResponse,
      },
    },
  )

  .patch(
    "/",
    async function updateVideoAudioTrack({ video, params, body, status }) {
      const result = await MediaService.updateAudioTrack(video, params.trackId, body);
      if (!result.ok) return status(result.code, { error: result.error });
      return { status: "updated", audioTrackId: params.trackId };
    },
    {
      detail: operation("Videos", "Update an audio track", {
        description:
          "Change a track's name, language or role, or make it the default (`isDefault: true` clears the flag on the others).",
      }),
      beforeHandle: function requireEditor({ video, principal, status }) {
        return canEditVideo(principal, video) ? undefined : status(403, { error: EDIT_VIDEO_FORBIDDEN });
      },
      body: UpdateAudioTrackBody,
      response: { 200: AudioTrackStatusResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/",
    async function deleteVideoAudioTrack({ video, params, status }) {
      const result = await MediaService.deleteAudioTrack(video, params.trackId);
      if (!result.ok) return status(result.code, { error: result.error });
      return { status: "deleted", audioTrackId: params.trackId };
    },
    {
      detail: operation("Videos", "Delete an audio track", {
        description:
          "Deletes an uploaded track and its files. A track of the uploaded file cannot be deleted (404): replace the file instead.",
      }),
      beforeHandle: function requireEditor({ video, principal, status }) {
        return canEditVideo(principal, video) ? undefined : status(403, { error: EDIT_VIDEO_FORBIDDEN });
      },
      response: { 200: AudioTrackStatusResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
