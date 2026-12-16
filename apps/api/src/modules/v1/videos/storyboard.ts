import type { videos } from "@vidcastx/database/schema/video-schema";
import type { TranscodeJobData } from "@vidcastx/queue/types";
import { objectStorage } from "@server/lib/object-storage";

import { transcodeQueue } from "@vidcastx/queue";

type Video = typeof videos.$inferSelect;

/** Puts one storyboard-only job on the transcode queue. Swappable so tests need no BullMQ. */
export type EnqueueStoryboard = (job: TranscodeJobData) => Promise<unknown>;

const enqueueOnBullMq: EnqueueStoryboard = (job) => transcodeQueue.add("storyboard", job);

let enqueue: EnqueueStoryboard = enqueueOnBullMq;

/** Test seam: replace the queue. */
export function setStoryboardEnqueuer(next: EnqueueStoryboard): void {
  enqueue = next;
}

export type StoryboardBackfillResult =
  | { ok: true }
  | { ok: false; reason: "not_ready" | "trashed" | "no_source" | "source_deleted" | "unavailable" };

/**
 * Queue a storyboard-only job for a ready video, from the source file the
 * upload left at `raw/{orgId}/{videoId}.{ext}`. The worker records the
 * storyboard when it is done; the video's status never changes.
 */
export async function scheduleStoryboard(video: Video): Promise<StoryboardBackfillResult> {
  if (video.deletedAt) return { ok: false, reason: "trashed" };
  if (video.status !== "ready") return { ok: false, reason: "not_ready" };
  if (video.sourceDeletedAt) return { ok: false, reason: "source_deleted" };
  const source = video.masterAccessUrl;
  if (!source || !(await objectStorage().objectExists(source))) return { ok: false, reason: "no_source" };

  try {
    await enqueue({
      kind: "storyboard",
      videoId: video.id,
      orgId: video.orgId,
      userId: video.uploaderId,
      s3InputKey: source,
    });
  } catch (error) {
    console.error(`[storyboard] Could not queue the storyboard of ${video.id}`, error);
    return { ok: false, reason: "unavailable" };
  }
  console.warn(`[storyboard] Queued a storyboard for video ${video.id}`);
  return { ok: true };
}
