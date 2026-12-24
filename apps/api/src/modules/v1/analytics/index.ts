import type { Principal } from "@server/auth/principal";
import { createAnnotation, deleteAnnotation, findAnnotation } from "@server/analytics/annotations";
import { organizationAnalytics } from "@server/analytics/report";
import { accessControl } from "@server/auth";
import { canEditVideo, canManage, EDIT_VIDEO_FORBIDDEN } from "@server/auth/principal";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { inArray } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

import { stillUrl } from "../videos/presenter";
import { VideoService } from "../videos/service";
import {
  AnalyticsQuery,
  AnnotationParams,
  AnnotationResponse,
  CreateAnnotationBody,
  DeletedAnnotationResponse,
  ErrorResponse,
  OrganizationAnalyticsResponse,
} from "./model";

/** Why the caller may not note something on these charts, or null: a video's editors on it, managers on every chart. */
async function annotationRefusal(principal: Principal, videoId: string | null) {
  if (videoId === null) {
    return canManage(principal.role)
      ? null
      : { code: 403 as const, error: "Only owners and admins can annotate the organization's charts" };
  }
  const video = await VideoService.getVideoFor(videoId, principal);
  if (!video) return { code: 404 as const, error: "Video not found" };
  return canEditVideo(principal, video) ? null : { code: 403 as const, error: EDIT_VIDEO_FORBIDDEN };
}

/** The most viewed videos with what a list shows of them: length and poster (none for a trashed video). */
async function withPosters<T extends { videoId: string }>(topVideos: T[]) {
  if (topVideos.length === 0) return [];
  const rows = await db.query.videos.findMany({
    where: inArray(
      videos.id,
      topVideos.map((video) => video.videoId),
    ),
    columns: { id: true, duration: true, playbackId: true, playbackPolicy: true, deletedAt: true },
    with: { assets: { columns: { type: true, storageKey: true } } },
  });
  return Promise.all(
    topVideos.map(async (top) => {
      const video = rows.find((row) => row.id === top.videoId);
      const poster = video?.deletedAt === null ? video.assets.find((asset) => asset.type === "thumbnail") : undefined;
      return {
        ...top,
        duration: video?.duration ?? null,
        thumbnailUrl: video ? await stillUrl(video, poster, "thumbnail") : null,
      };
    }),
  );
}

/**
 * The organization's viewer analytics (MKT-01): views, watch time, viewers
 * and completions by day, device and referring site, and its most watched
 * videos. Every member who sees the whole library can read them.
 */
export const organizationAnalyticsController = new Elysia({
  prefix: "/organization/analytics",
  name: "organization-analytics-controller",
})
  .use(accessControl)
  // The most watched videos name videos from every folder.
  .guard({ principal: true, requireFullLibrary: true })
  .get(
    "/",
    async function getOrganizationAnalytics({ principal, query }) {
      const report = await organizationAnalytics(principal.orgId, query.range ?? query.days ?? 30);
      return { ...report, topVideos: await withPosters(report.topVideos) };
    },
    {
      detail: operation("Organization", "Get the organization's viewer analytics", {
        description:
          "Totals, one entry per day (zeros included), devices, the top 10 referring sites and the 10 most viewed videos over the last `days` days (UTC), and the top countries when the server's proxy names them. Pass `range=all` for everything since the first view. Numbers trail the players by up to 10 seconds. No address or viewer ID is kept.",
      }),
      query: AnalyticsQuery,
      response: { 200: OrganizationAnalyticsResponse, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  );

/** Notes on days of the analytics charts ("Newsletter send"). */
export const analyticsAnnotationsController = new Elysia({
  prefix: "/organization/analytics/annotations",
  name: "analytics-annotations-controller",
})
  .use(accessControl)
  .guard({ principal: true })
  .post(
    "/",
    async function createAnalyticsAnnotation({ principal, body, status }) {
      const videoId = body.videoId ?? null;
      const refusal = await annotationRefusal(principal, videoId);
      if (refusal) return status(refusal.code, { error: refusal.error });
      return createAnnotation({
        orgId: principal.orgId,
        videoId,
        day: body.day,
        label: body.label.trim(),
        createdBy: principal.userId,
      });
    },
    {
      detail: operation("Organization", "Annotate the analytics charts", {
        description:
          "Notes what happened on a day, such as a newsletter: on one video's charts with `videoId` (whoever may edit the video), else on every chart of the organization (owners, admins and API keys). Reports list them as `annotations`.",
      }),
      body: CreateAnnotationBody,
      response: { 200: AnnotationResponse, 400: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )
  .delete(
    "/:annotationId",
    async function deleteAnalyticsAnnotation({ principal, params, status }) {
      const annotation = await findAnnotation(principal.orgId, params.annotationId);
      if (!annotation) return status(404, { error: "Annotation not found" });
      const refusal = await annotationRefusal(principal, annotation.videoId);
      if (refusal) return status(refusal.code, { error: refusal.error });
      await deleteAnnotation(annotation.id);
      return { status: "deleted" as const };
    },
    {
      detail: operation("Organization", "Delete a chart annotation", {
        description: "Whoever may create it may delete it.",
      }),
      params: AnnotationParams,
      response: { 200: DeletedAnnotationResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
