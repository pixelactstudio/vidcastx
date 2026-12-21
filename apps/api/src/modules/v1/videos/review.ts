import { accessControl } from "@server/auth";
import { canEditVideo, EDIT_VIDEO_FORBIDDEN } from "@server/auth/principal";
import { notifyReviewRequested } from "@server/notifications/notify";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import { REVIEW_ACTIONS } from "@vidcastx/database/schema/video-review-schema";
import { REVIEW_STATUSES } from "@vidcastx/database/schema/video-schema";

import { ErrorResponse, VideoIdParam } from "./model";
import { recordReview, reviewHistory } from "./publishing";
import { VideoService } from "./service";

const ReviewResponse = t.Object({
  status: t.Nullable(t.UnionEnum(REVIEW_STATUSES, { description: "Null when the video was never reviewed" })),
  events: t.Array(
    t.Object({
      id: t.String(),
      action: t.UnionEnum(REVIEW_ACTIONS),
      comment: t.Nullable(t.String()),
      actorId: t.Nullable(t.String({ description: "Null for an API key or a deleted account" })),
      actorName: t.Nullable(t.String()),
      createdAt: t.Date(),
    }),
    { description: "The review history, oldest first" },
  ),
});

const ReviewBody = t.Object({
  action: t.Union([t.Literal("request"), t.Literal("approve"), t.Literal("request_changes"), t.Literal("comment")], {
    description:
      "`request` asks for review (anyone who may edit the video), `approve` and `request_changes` decide (owners, admins and API keys), `comment` adds a note",
  }),
  comment: t.Optional(
    t.String({ maxLength: 2000, description: "Required for `request_changes` and `comment`; optional otherwise" }),
  ),
});

/** `/videos/:id/review`: the review before publishing (MKT-19). */
export const reviewController = new Elysia({ prefix: "/:id/review", name: "video-review-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .get(
    "/",
    async function getVideoReview({ video }) {
      return { status: video.reviewStatus, events: await reviewHistory(video.id) };
    },
    {
      detail: operation("Videos", "Get a video's review", {
        description: "The review status and its history: who asked, approved, sent it back or commented, and when.",
      }),
      response: { 200: ReviewResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/",
    async function addVideoReviewStep({ video, body, principal, status }) {
      if (body.action === "request" && !canEditVideo(principal, video)) {
        return status(403, { error: EDIT_VIDEO_FORBIDDEN });
      }
      const result = await recordReview(principal, video, body.action, body.comment);
      if (!result.ok) return status(result.code, { error: result.error });
      if (body.action === "request") await notifyReviewRequested(video.id, principal.userId, body.comment);
      return { status: result.status, events: await reviewHistory(video.id) };
    },
    {
      detail: operation("Videos", "Add a review step", {
        description:
          "Ask for review (`request`, the status becomes `pending`), approve it (`approved`), send it back with a comment (`changes_requested`), or `comment`. When the organization has `requireReview` on, a member makes a video public or schedules it only once it is `approved`. Sends `video.review.updated`.",
      }),
      body: ReviewBody,
      response: {
        200: ReviewResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  );
