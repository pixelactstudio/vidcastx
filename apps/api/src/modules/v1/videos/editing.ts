import { checkChapters, saveChapters, saveSummary } from "@server/ai/edit";
import { accessControl } from "@server/auth";
import { canEditVideo, EDIT_VIDEO_FORBIDDEN } from "@server/auth/principal";
import { NOT_AN_IMAGE, readImageFile } from "@server/lib/image-file";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { eq, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

import { emitVideoEvent } from "./events";
import {
  ChaptersBody,
  ErrorResponse,
  NotifyBody,
  PosterBody,
  SuccessResponse,
  SummaryBody,
  TranscodeLogResponse,
  VideoIdParam,
} from "./model";
import { removePoster, savePoster } from "./poster";
import { VideoService } from "./service";

/** What a person sets by hand on one video beyond its fields: poster image, chapters, summary; and its job log. */
export const videoEditingController = new Elysia({ prefix: "/:id", name: "video-editing-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoFor(params.id, principal);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .get(
    "/transcode-log",
    async function getTranscodeLog({ video }) {
      return { lines: await VideoService.transcodeLog(video) };
    },
    {
      detail: operation("Videos", "Get a video's transcode log", {
        description:
          "What the transcoder noted while working on the video, oldest first: attempts, renditions, uploads. A finished transcode's log is dropped; a failed one's is kept for a week.",
      }),
      response: { 200: TranscodeLogResponse, 404: ErrorResponse },
    },
  )

  .put(
    "/ready-notification",
    async function setReadyNotification({ video, body, principal, status }) {
      const { userId } = principal;
      if (userId === null) return status(400, { error: "An API key has no email address" });
      const without = sql`array_remove(${videos.readyNotifyUserIds}, ${userId}::text)`;
      await db
        .update(videos)
        .set({ readyNotifyUserIds: body.enabled ? sql`array_append(${without}, ${userId}::text)` : without })
        .where(eq(videos.id, video.id));
      return { status: body.enabled ? "on" : "off", videoId: video.id };
    },
    {
      detail: operation("Videos", "Ask for an email when a video is ready", {
        description:
          "Emails you once this video finishes processing, whatever your account's notification settings. Any member can ask; API keys cannot.",
      }),
      body: NotifyBody,
      response: { 200: SuccessResponse, 400: ErrorResponse, 404: ErrorResponse },
    },
  )

  .guard({
    beforeHandle: function requireEditor({ video, principal, status }) {
      return canEditVideo(principal, video) ? undefined : status(403, { error: EDIT_VIDEO_FORBIDDEN });
    },
  })

  .post(
    "/poster",
    async function uploadVideoPoster({ video, body, status }) {
      const image = await readImageFile(body.image);
      if (!image) return status(400, { error: NOT_AN_IMAGE });
      await savePoster(video, image);
      await emitVideoEvent("video.updated", video.id);
      return { status: "updated", videoId: video.id };
    },
    {
      detail: operation("Videos", "Upload a poster", {
        description:
          "Uses your own image as the poster, at once. It stays through re-transcodes and file replacements until `DELETE` goes back to a frame of the video. Sends `video.updated`.",
      }),
      body: PosterBody,
      response: { 200: SuccessResponse, 400: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/poster",
    async function deleteVideoPoster({ video, status }) {
      if (!(await removePoster(video))) return status(409, { error: "The poster is not an uploaded image" });
      await emitVideoEvent("video.updated", video.id);
      return { status: "deleted", videoId: video.id };
    },
    {
      detail: operation("Videos", "Remove an uploaded poster", {
        description: "Goes back to the frame the transcoder took. Sends `video.updated`.",
      }),
      response: { 200: SuccessResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
    },
  )

  .put(
    "/chapters",
    async function saveVideoChapters({ video, body, status }) {
      const checked = checkChapters(body.chapters, video.duration);
      if (!checked.ok) return status(400, { error: checked.error });
      await saveChapters(video, checked.chapters);
      return { status: "updated", videoId: video.id };
    },
    {
      detail: operation("Videos", "Save a video's chapters", {
        description:
          "Replaces every chapter with the ones sent, whether the AI or a person wrote them. Players show them at once. Running the AI's metadata stage again replaces them.",
      }),
      body: ChaptersBody,
      response: { 200: SuccessResponse, 400: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .put(
    "/summary",
    async function saveVideoSummary({ video, body }) {
      await saveSummary(video, body);
      return { status: "updated", videoId: video.id };
    },
    {
      detail: operation("Videos", "Save a video's summary", {
        description:
          "Replaces the summary's text and key points; its topics stay. Running the AI's metadata stage again replaces it.",
      }),
      body: SummaryBody,
      response: { 200: SuccessResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
