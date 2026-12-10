import type { TranscodeJobData } from "@vidcastx/queue/types";

import { transcodeQueue } from "@vidcastx/queue";

/** Puts one downloads or audio-track job on the transcode queue. Swappable so tests need no BullMQ. */
export type EnqueueMediaJob = (job: TranscodeJobData) => Promise<unknown>;

const enqueueOnBullMq: EnqueueMediaJob = (job) => transcodeQueue.add(job.kind ?? "transcode", job);

let enqueue: EnqueueMediaJob = enqueueOnBullMq;

/** Test seam: replace the queue. */
export function setMediaJobEnqueuer(next: EnqueueMediaJob): void {
  enqueue = next;
}

/** Queue a job that works on a ready video without changing its status. */
export async function enqueueMediaJob(job: TranscodeJobData): Promise<void> {
  await enqueue(job);
}
