import { and, eq, inArray, lte, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

export const STALE_FAILURE_REASON = "Processing timed out";

const ACTIVE_STATUSES = ["dispatched", "processing"] as const;

export interface ReaperConfig {
  /** How long a video may sit in `dispatched`/`processing` without any update. */
  timeoutMs: number;
  /** Re-queues allowed before the video is failed for good. */
  maxRequeues: number;
}

interface ReapCandidate {
  status: (typeof videos.$inferSelect)["status"];
  updatedAt: Date;
  requeueCount: number;
}

export type ReapAction = "keep" | "requeue" | "fail";

/** Decide what to do with one video. Pure: all the reaper's policy lives here. */
export function planStaleVideo(video: ReapCandidate, now: Date, config: ReaperConfig): ReapAction {
  const isActive = (ACTIVE_STATUSES as readonly string[]).includes(video.status);
  if (!isActive) return "keep";
  if (now.getTime() - video.updatedAt.getTime() < config.timeoutMs) return "keep";
  return video.requeueCount < config.maxRequeues ? "requeue" : "fail";
}

/**
 * A worker that crashed or lost its job leaves the video `dispatched` or
 * `processing` forever, which also blocks the rest of its organization's
 * queue. Put such videos back in the queue (bounded), then fail them.
 *
 * The updates repeat the staleness check in SQL, so a worker that reports in
 * between the read and the write wins.
 */
export async function reapStaleVideos(
  config: ReaperConfig,
  now: Date = new Date(),
): Promise<{ requeued: number; failed: number }> {
  const cutoff = new Date(now.getTime() - config.timeoutMs);
  const candidates = await db
    .select({ id: videos.id, status: videos.status, updatedAt: videos.updatedAt, requeueCount: videos.requeueCount })
    .from(videos)
    .where(and(inArray(videos.status, [...ACTIVE_STATUSES]), lte(videos.updatedAt, cutoff)));

  const stillStale = (id: string) =>
    and(eq(videos.id, id), inArray(videos.status, [...ACTIVE_STATUSES]), lte(videos.updatedAt, cutoff));

  let requeued = 0;
  let failed = 0;
  for (const video of candidates) {
    const action = planStaleVideo(video, now, config);
    if (action === "keep") continue;

    if (action === "requeue") {
      const rows = await db
        .update(videos)
        .set({ status: "queued", requeueCount: sql`${videos.requeueCount} + 1` })
        .where(stillStale(video.id))
        .returning({ id: videos.id });
      requeued += rows.length;
      if (rows.length > 0) console.warn(`[Reaper] Re-queued stale video ${video.id} (was ${video.status})`);
    } else {
      const rows = await db
        .update(videos)
        .set({ status: "failed", errorReason: STALE_FAILURE_REASON })
        .where(stillStale(video.id))
        .returning({ id: videos.id });
      failed += rows.length;
      if (rows.length > 0)
        console.error(`[Reaper] Failed stale video ${video.id} after ${String(video.requeueCount)} re-queues`);
    }
  }

  return { requeued, failed };
}
