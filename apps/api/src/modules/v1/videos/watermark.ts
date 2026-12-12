import { accessControl } from "@server/auth";
import { canEditVideo, EDIT_VIDEO_FORBIDDEN } from "@server/auth/principal";
import { operation } from "@server/openapi/operation";
import { MAX_WATERMARK_TEXT, setVideoWatermark, videoWatermark } from "@server/watermark/service";
import { Elysia, t } from "elysia";

import { ErrorResponse, VideoIdParam } from "./model";
import { VideoService } from "./service";

const VideoWatermarkResponse = t.Object({
  mode: t.UnionEnum(["organization", "custom", "off"], {
    description: "`organization`: the organization's watermark; `custom`: this video's own text; `off`: none.",
  }),
  text: t.Nullable(t.String({ description: "This video's own text, for `custom`." })),
  appliedText: t.Nullable(
    t.String({ description: "The text burned in when the video is transcoded. Null: no watermark." }),
  ),
  editable: t.Boolean({ description: "False once the video is transcoded: its renditions are already made." }),
});

const VideoWatermarkBody = t.Object({
  mode: t.UnionEnum(["organization", "custom", "off"]),
  text: t.Optional(t.String({ maxLength: MAX_WATERMARK_TEXT, description: "Needed for `custom`; one line." })),
});

/** `/videos/:id/watermark`: a video's own watermark (MKT-37), chosen before it is transcoded. */
export const videoWatermarkController = new Elysia({ prefix: "/:id/watermark", name: "video-watermark-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoFor(params.id, principal);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })
  .get(
    "/",
    async function getVideoWatermark({ video }) {
      return videoWatermark(video.orgId, video);
    },
    {
      detail: operation("Videos", "Get a video's watermark", {
        description: "Whether the video takes the organization's watermark, its own text or none, and what applies.",
      }),
      response: { 200: VideoWatermarkResponse, 404: ErrorResponse },
    },
  )
  .put(
    "/",
    async function setVideoWatermarkChoice({ video, body, principal, status }) {
      if (!canEditVideo(principal, video)) {
        return status(403, { error: EDIT_VIDEO_FORBIDDEN });
      }
      const result = await setVideoWatermark(video, body);
      if (!result.ok) return status(result.code, { error: result.error });
      const updated = await VideoService.getVideoFor(video.id, principal);
      if (!updated) return status(404, { error: "Video not found" });
      return videoWatermark(updated.orgId, updated);
    },
    {
      detail: operation("Videos", "Set a video's watermark", {
        description:
          "Burn the organization's watermark, this video's own text, or nothing into the video's renditions. Set it after creating the video and before its upload completes: once the video is transcoded the answer is 409.",
      }),
      body: VideoWatermarkBody,
      response: {
        200: VideoWatermarkResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  );
