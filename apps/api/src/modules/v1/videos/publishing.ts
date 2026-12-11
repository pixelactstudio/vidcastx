import type { Principal } from "@server/auth/principal";
import type { ReviewAction } from "@vidcastx/database/schema/video-review-schema";
import type { ReviewStatus } from "@vidcastx/database/schema/video-schema";
import { canManage } from "@server/auth/principal";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";

import { and, asc, eq, isNotNull, isNull, lte, notInArray, or } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization, user } from "@vidcastx/database/schema/auth-schema";
import { videoReviewEvents } from "@vidcastx/database/schema/video-review-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { resolveOrgDefaults } from "../organization-settings/service";
import { emitReviewUpdated, emitVideoEvent } from "./events";

/** The refusal when a member publishes without an approved review. */
export const REVIEW_REQUIRED =
  "This organization reviews videos before they are published: ask for a review and wait for an owner or admin to approve it";

/** What a change asks of a video's publishing: going public now, or on a schedule. */
export interface PublishChange {
  visibility?: "private" | "public" | undefined;
  scheduledAt?: Date | null | undefined;
}

/** The part of a video the publishing rules read. */
export interface PublishableVideo {
  visibility: "private" | "public";
  reviewStatus: ReviewStatus | null;
}

/** Whether `change` would make `video` public, now or later. */
export function publishes(video: PublishableVideo, change: PublishChange): boolean {
  const goesPublic = change.visibility === "public" && video.visibility !== "public";
  const schedules = change.scheduledAt !== undefined && change.scheduledAt !== null;
  return goesPublic || schedules;
}

/**
 * Why `change` may not be made, or null when it may (MKT-19). A schedule must be in the future and
 * is only for a video that stays private. In an organization that requires review, a member (not an
 * owner, admin or API key) publishes or schedules only an approved video.
 */
export async function publishRefusal(
  principal: Pick<Principal, "role" | "orgId">,
  video: PublishableVideo,
  change: PublishChange,
  now: Date = new Date(),
): Promise<{ code: 400 | 403; error: string } | null> {
  if (change.scheduledAt) {
    if (change.scheduledAt.getTime() <= now.getTime()) {
      return { code: 400, error: "scheduledAt must be in the future" };
    }
    const visibility = change.visibility ?? video.visibility;
    if (visibility === "public")
      return { code: 400, error: "Only a private video can be scheduled; it is already public" };
  }
  if (!publishes(video, change) || canManage(principal.role)) return null;
  if (video.reviewStatus === "approved") return null;
  const { requireReview } = await resolveOrgDefaults(principal.orgId);
  return requireReview ? { code: 403, error: REVIEW_REQUIRED } : null;
}

/** Whether a member's new video must start private: the organization reviews videos first. */
export async function mustStartPrivate(principal: Pick<Principal, "role" | "orgId">): Promise<boolean> {
  if (canManage(principal.role)) return false;
  return (await resolveOrgDefaults(principal.orgId)).requireReview;
}

/** What each review request does to the review status, and who may send it. */
const REVIEW_STEPS = {
  request: { action: "requested", status: "pending", managerOnly: false },
  approve: { action: "approved", status: "approved", managerOnly: true },
  request_changes: { action: "changes_requested", status: "changes_requested", managerOnly: true },
  comment: { action: "comment", status: null, managerOnly: false },
} as const satisfies Record<string, { action: ReviewAction; status: ReviewStatus | null; managerOnly: boolean }>;

export type ReviewStep = keyof typeof REVIEW_STEPS;

export type ReviewResult =
  | { ok: true; status: ReviewStatus | null }
  | { ok: false; code: 400 | 403 | 409; error: string };

/**
 * Record a review step and send `video.review.updated`. Asking for review needs the right to edit
 * the video (checked by the route); approving and requesting changes need an owner or admin;
 * requesting changes needs a comment.
 */
export async function recordReview(
  principal: Pick<Principal, "role" | "orgId" | "userId">,
  video: { id: string; reviewStatus: ReviewStatus | null; deletedAt: Date | null },
  step: ReviewStep,
  comment: string | undefined,
): Promise<ReviewResult> {
  const rule = REVIEW_STEPS[step];
  if (rule.managerOnly && !canManage(principal.role)) {
    return { ok: false, code: 403, error: "Only an owner or admin can approve or request changes" };
  }
  const text = comment?.trim() ?? "";
  if (step === "comment" && text === "") return { ok: false, code: 400, error: "Write a comment" };
  if (step === "request_changes" && text === "") {
    return { ok: false, code: 400, error: "Say what needs to change in a comment" };
  }
  if (video.deletedAt) return { ok: false, code: 409, error: "The video is in the trash" };
  if (step === "request" && video.reviewStatus === "pending") {
    return { ok: false, code: 409, error: "A review is already pending" };
  }

  const status = rule.status ?? video.reviewStatus;
  await db.transaction(async (tx) => {
    await tx.insert(videoReviewEvents).values({
      orgId: principal.orgId,
      videoId: video.id,
      actorId: principal.userId,
      action: rule.action,
      comment: text === "" ? null : text,
    });
    if (rule.status !== null) {
      await tx.update(videos).set({ reviewStatus: rule.status }).where(eq(videos.id, video.id));
    }
  });
  await emitReviewUpdated(video.id, {
    action: rule.action,
    comment: text === "" ? null : text,
    actorId: principal.userId,
  });
  return { ok: true, status };
}

/** A video's review history, oldest first, with each actor's name. */
export async function reviewHistory(videoId: string) {
  return db
    .select({
      id: videoReviewEvents.id,
      action: videoReviewEvents.action,
      comment: videoReviewEvents.comment,
      actorId: videoReviewEvents.actorId,
      actorName: user.name,
      createdAt: videoReviewEvents.createdAt,
    })
    .from(videoReviewEvents)
    .leftJoin(user, eq(user.id, videoReviewEvents.actorId))
    .where(eq(videoReviewEvents.videoId, videoId))
    .orderBy(asc(videoReviewEvents.createdAt), asc(videoReviewEvents.id));
}

/** Most videos one run of the scheduled-publish job publishes. */
const PUBLISH_BATCH = 100;

/**
 * Publish every video whose scheduled time has come (MKT-19): make it public, clear the schedule
 * and send `video.published`. A video waits while it is not ready yet, is taken down, or its review
 * is pending or sent back; trashed videos and deleted organizations are skipped. Each update is
 * conditional, so two API instances never publish one video twice. Returns how many it published.
 */
export async function publishScheduledVideos(now: Date): Promise<number> {
  const due = await db
    .select({ id: videos.id })
    .from(videos)
    .innerJoin(organization, eq(organization.id, videos.orgId))
    .where(
      and(
        isNotNull(videos.scheduledAt),
        lte(videos.scheduledAt, now),
        eq(videos.status, "ready"),
        eq(videos.visibility, "private"),
        isNull(videos.deletedAt),
        isNull(videos.takenDownAt),
        isNull(organization.deletedAt),
        or(isNull(videos.reviewStatus), notInArray(videos.reviewStatus, ["pending", "changes_requested"])),
      ),
    )
    .orderBy(asc(videos.scheduledAt))
    .limit(PUBLISH_BATCH);

  let published = 0;
  for (const { id } of due) {
    const [row] = await db
      .update(videos)
      .set({ visibility: "public", publishedAt: now, scheduledAt: null })
      .where(and(eq(videos.id, id), lte(videos.scheduledAt, now), eq(videos.visibility, "private")))
      .returning({ playbackId: videos.playbackId });
    if (!row) continue;
    published += 1;
    await invalidatePlayable(row.playbackId);
    await emitVideoEvent("video.published", id);
  }
  return published;
}
