import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { TakedownBody } from "../reports/model";
import { reinstate, takeDown } from "../reports/service";
import { ErrorResponse, SuccessResponse, VideoIdParam } from "./model";
import { VideoService } from "./service";

/** `/videos/:id/takedown` and `/reinstate` (MKT-36): owners, admins and API keys only. */
export const moderationController = new Elysia({ prefix: "/:id", name: "video-moderation-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .post(
    "/takedown",
    async function takeVideoDown({ video, principal, body, status }) {
      if (!(await takeDown(principal, video.id, body.reason))) {
        return status(409, { error: "The video is already taken down" });
      }
      return { status: "taken_down", videoId: video.id };
    },
    {
      detail: operation("Videos", "Take a video down", {
        description:
          "The video stops playing everywhere (watch page, embed, playlists, HLS) and its open abuse reports become `actioned`. It stays in the library; `POST /v1/videos/:id/reinstate` lets it play again. Sends `video.taken_down`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      body: TakedownBody,
      response: { 200: SuccessResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
    },
  )

  .post(
    "/reinstate",
    async function reinstateVideo({ video, status }) {
      if (!(await reinstate(video.id))) return status(409, { error: "The video is not taken down" });
      return { status: "reinstated", videoId: video.id };
    },
    {
      detail: operation("Videos", "Reinstate a taken-down video", {
        description:
          "The video plays again. Sends `video.reinstated`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      response: { 200: SuccessResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
    },
  );
