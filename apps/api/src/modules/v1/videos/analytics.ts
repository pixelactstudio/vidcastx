import { videoAnalytics } from "@server/analytics/report";
import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { AnalyticsQuery, VideoAnalyticsResponse } from "../analytics/model";
import { ErrorResponse, VideoIdParam } from "./model";
import { VideoService } from "./service";

/** `/videos/:id/analytics`: one video's viewer analytics (MKT-01). */
export const videoAnalyticsController = new Elysia({ prefix: "/:id/analytics", name: "video-analytics-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoFor(params.id, principal);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })
  .get(
    "/",
    async function getVideoAnalytics({ video, query }) {
      return videoAnalytics(video, query.range ?? query.days ?? 30);
    },
    {
      detail: operation("Videos", "Get a video's viewer analytics", {
        description:
          "Views, unique viewers, watch time and completions over the last `days` days (UTC): totals, one entry per day (zeros included), by device and by referring site (top 10), by country when the server's proxy names it, and the audience retention over the video. Pass `range=all` for everything since the first view. Players report them; numbers trail by up to 10 seconds. No address or viewer ID is kept.",
      }),
      query: AnalyticsQuery,
      response: { 200: VideoAnalyticsResponse, 400: ErrorResponse, 404: ErrorResponse },
    },
  );
