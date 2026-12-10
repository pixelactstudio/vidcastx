import type { VideoIngestJobData } from "@vidcastx/queue/types";

import { videoIngestQueue } from "@vidcastx/queue";

import { markIngestFailed } from "./ingest";

/** Puts one fetch on the queue. Swappable so tests drive `ingestVideo` themselves. */
export type EnqueueIngest = (job: VideoIngestJobData) => Promise<unknown>;

const enqueueOnBullMq: EnqueueIngest = (job) =>
  // jobId = videoId: a video is fetched at most once.
  videoIngestQueue.add("ingest", job, { jobId: job.videoId });

let enqueue: EnqueueIngest = enqueueOnBullMq;

export function setIngestEnqueuer(next: EnqueueIngest): void {
  enqueue = next;
}

/**
 * Queue the fetch of a new URL video. If it cannot be queued the video
 * would wait as a draft forever, so it fails right away instead.
 */
export async function startIngest(job: VideoIngestJobData): Promise<void> {
  try {
    await enqueue(job);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    console.error(`[ingest] Could not queue the fetch of video ${job.videoId}`, error);
    await markIngestFailed(job.videoId);
  }
}
