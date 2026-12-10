import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import { ProgressResponse, ViewerListQuery, ViewerListResponse } from "../viewer-progress/model";
import { presentProgress, ViewerProgressService } from "../viewer-progress/service";
import { ErrorResponse, VIEWER_ID_PATTERN, VideoIdParam } from "./model";
import { VideoService } from "./service";

/** `/videos/:id/viewers`: identified viewers' progress (MKT-27). Any member may read it. */
export const viewersController = new Elysia({ prefix: "/:id/viewers", name: "video-viewers-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .get(
    "/",
    async function listVideoViewers({ video, query }) {
      const [totals, rows] = await Promise.all([
        ViewerProgressService.totals(video.id),
        ViewerProgressService.listForVideo(video.id, query.before),
      ]);
      return { ...totals, items: rows.map((row) => presentProgress(row, video.duration)) };
    },
    {
      detail: operation("Videos", "List a video's viewers", {
        description:
          "Progress of the viewers named in playback tokens (`viewerId` on `POST /v1/videos/:id/playback-token`), most recently active first. Anonymous viewers are not tracked.",
      }),
      query: ViewerListQuery,
      response: { 200: ViewerListResponse, 404: ErrorResponse },
    },
  )

  .get(
    "/:viewerId/progress",
    async function getViewerProgress({ video, params, status }) {
      const row = await ViewerProgressService.forVideo(video.id, params.viewerId);
      if (!row) return status(404, { error: "This viewer has no progress in the video" });
      return presentProgress(row, video.duration);
    },
    {
      params: t.Object({ id: t.String({ pattern: "^vid_" }), viewerId: t.String({ pattern: VIEWER_ID_PATTERN }) }),
      detail: operation("Videos", "Get a viewer's progress", {
        description:
          "Where the viewer is, what they watched and whether they completed the video (90% watched; `video.viewer.completed` fires then).",
      }),
      response: { 200: ProgressResponse, 404: ErrorResponse },
    },
  );
