import type { TranscodeJobData } from "@vidcastx/queue/types";
import { tryCatch } from "@server/utils/try-catch";

import { and, eq, inArray, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { transcodeQueue } from "@vidcastx/queue";
import { redis } from "@vidcastx/redis";

const DISPATCHER_LOCK = "dispatcher:lock";

/** Puts one transcode job on the queue. Injected so the dispatch rules can be tested without BullMQ. */
export type EnqueueTranscode = (job: TranscodeJobData) => Promise<unknown>;

const enqueueOnBullMq: EnqueueTranscode = (job) => transcodeQueue.add("process-video", job);

/**
 * Fairness rule: strictly one active transcode per organization. From the
 * queued videos (oldest first) pick the head of each organization's line,
 * skipping organizations that already have a dispatched/processing video.
 */
export function planDispatch<T extends { orgId: string; createdAt: Date }>(
  queued: readonly T[],
  busyOrgIds: ReadonlySet<string>,
): T[] {
  const claimed = new Set(busyOrgIds);
  const plan: T[] = [];
  for (const video of queued.toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    if (claimed.has(video.orgId)) continue;
    claimed.add(video.orgId);
    plan.push(video);
  }
  return plan;
}

type QueuedVideo = typeof videos.$inferSelect;

/** Source is unusable: fail it so it cannot sit at the head of its organization's line forever. */
async function failUnprocessable(video: QueuedVideo): Promise<void> {
  console.error(`[Dispatcher] Failing video ${video.id} — missing uploader or master key`);
  await db
    .update(videos)
    .set({ status: "failed", errorReason: "Source file is missing" })
    .where(and(eq(videos.id, video.id), eq(videos.status, "queued")));
}

/** queued → dispatched → BullMQ. A failed enqueue puts the video back so the next tick retries it. */
async function dispatchOne(video: QueuedVideo, enqueue: EnqueueTranscode): Promise<void> {
  if (!video.uploaderId || !video.masterAccessUrl) return failUnprocessable(video);

  const [claimed] = await db
    .update(videos)
    .set({ status: "dispatched" })
    .where(and(eq(videos.id, video.id), eq(videos.status, "queued")))
    .returning({ id: videos.id });
  if (!claimed) return;

  const [, enqueueError] = await tryCatch(
    enqueue({ videoId: video.id, orgId: video.orgId, userId: video.uploaderId, s3InputKey: video.masterAccessUrl }),
  );
  if (enqueueError) {
    console.error(`[Dispatcher] Could not queue video ${video.id}, returning it to the queue:`, enqueueError);
    await db
      .update(videos)
      .set({ status: "queued" })
      .where(and(eq(videos.id, video.id), eq(videos.status, "dispatched")));
    return;
  }

  console.warn(`[Dispatcher] Queued video ${video.id} for Org ${video.orgId}`);
}

/** One dispatch pass (no locking). Exported for tests; production goes through `dispatchFairly`. */
export async function dispatchQueuedVideos(enqueue: EnqueueTranscode): Promise<void> {
  const active = await db
    .select({ orgId: videos.orgId })
    .from(videos)
    .where(inArray(videos.status, ["dispatched", "processing"]));

  const queued = await db
    .select()
    .from(videos)
    .where(and(eq(videos.status, "queued"), isNull(videos.deletedAt)));

  const plan = planDispatch(queued, new Set(active.map((video) => video.orgId)));
  if (plan.length === 0) return;

  console.warn(`[Dispatcher] Found ${String(plan.length)} fair jobs to dispatch...`);
  await Promise.all(plan.map((video) => dispatchOne(video, enqueue)));
}

/**
 * Runs every few seconds to safely move videos from the DB into BullMQ
 * ensuring strictly 1 active transcode per organization. A Redis lock keeps
 * multiple API instances from dispatching at once.
 */
export async function dispatchFairly(): Promise<void> {
  const acquiredLock = await redis.set(DISPATCHER_LOCK, "locked", "EX", 10, "NX");
  if (!acquiredLock) return;

  try {
    await dispatchQueuedVideos(enqueueOnBullMq);
  } catch (error) {
    console.error("[Dispatcher] Error during fair dispatch routing:", error);
  } finally {
    await redis.del(DISPATCHER_LOCK);
  }
}
