import { failVideo } from "@server/modules/v1/videos/events";

import { and, eq, inArray, lte, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { transcodeQueue } from "@vidcastx/queue";
import { transcodeJobId } from "@vidcastx/queue/types";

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

/** The BullMQ state of a job (`waiting`, `delayed`, `active`, `failed`…), or null when it is gone. */
export type JobStateOf = (jobId: string) => Promise<string | null>;

/** States in which a job will still run: in line for a worker, or waiting out a retry delay. */
const WAITING_JOB_STATES = new Set(["waiting", "delayed", "prioritized", "waiting-children"]);

const jobStateOnBullMq: JobStateOf = async (jobId) => {
  const job = await transcodeQueue.getJob(jobId);
  return job ? await job.getState() : null;
};

/**
 * Whether a stale-looking video is only waiting on BullMQ. A dispatched video
 * whose job is in line or running is not lost; a processing video whose job
 * waits out a retry delay (TRANSCODE_RETRY_BASE_SECONDS) is not either. A
 * processing video whose job is active but sends no heartbeat is stuck.
 */
function waitsOnQueue(status: string, state: string | null): boolean {
  if (state === null) return false;
  if (WAITING_JOB_STATES.has(state)) return true;
  return status === "dispatched" && state === "active";
}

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
 * queue. Put such videos back in the queue (bounded), then fail them. A
 * video whose BullMQ job is still waiting (`waitsOnQueue`) is left alone.
 *
 * The updates repeat the staleness check in SQL, so a worker that reports in
 * between the read and the write wins.
 */
export async function reapStaleVideos(
  config: ReaperConfig,
  now: Date = new Date(),
  jobStateOf: JobStateOf = jobStateOnBullMq,
): Promise<{ requeued: number; failed: number }> {
  const cutoff = new Date(now.getTime() - config.timeoutMs);
  const candidates = await db
    .select({
      id: videos.id,
      status: videos.status,
      updatedAt: videos.updatedAt,
      requeueCount: videos.requeueCount,
    })
    .from(videos)
    .where(and(inArray(videos.status, [...ACTIVE_STATUSES]), lte(videos.updatedAt, cutoff)));

  const stillStale = (id: string) =>
    and(eq(videos.id, id), inArray(videos.status, [...ACTIVE_STATUSES]), lte(videos.updatedAt, cutoff));

  let requeued = 0;
  let failed = 0;
  for (const video of candidates) {
    const action = planStaleVideo(video, now, config);
    if (action === "keep") continue;
    // A job still in BullMQ is in line, not lost: when more organizations have work than the workers have
    // slots, a job can wait longer than the timeout. Re-queueing it would run it twice.
    if (waitsOnQueue(video.status, await jobStateOf(transcodeJobId(video.id, video.requeueCount)))) continue;

    if (action === "requeue") {
      const rows = await db
        .update(videos)
        .set({ status: "queued", requeueCount: sql`${videos.requeueCount} + 1` })
        .where(stillStale(video.id))
        .returning({ id: videos.id });
      requeued += rows.length;
      if (rows.length > 0) console.warn(`[Reaper] Re-queued stale video ${video.id} (was ${video.status})`);
    } else {
      const wasFailed = await failVideo(video.id, STALE_FAILURE_REASON, stillStale(video.id));
      if (wasFailed) {
        failed += 1;
        console.error(`[Reaper] Failed stale video ${video.id} after ${String(video.requeueCount)} re-queues`);
      }
    }
  }

  return { requeued, failed };
}
