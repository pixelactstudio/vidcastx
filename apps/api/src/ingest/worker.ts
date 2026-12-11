import type { Job } from "@vidcastx/queue";
import type { VideoIngestJobData } from "@vidcastx/queue/types";

import { DelayedError, Worker } from "@vidcastx/queue";
import { QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import type { IngestOutcome } from "./ingest";
import { ingestVideo } from "./ingest";
import { claimOrgSlot, ingestSettings, releaseOrgSlot } from "./org-slots";

/** How long a job waits before trying again when its organization is at its cap. */
const ORG_BUSY_DELAY_MS = 5000;

/**
 * Fetch one URL. When the organization already runs as many fetches as it
 * may, the job goes back to the queue (delayed, not failed) and the slot
 * goes to another organization's job.
 */
async function processIngest(job: Job<VideoIngestJobData>, token?: string): Promise<IngestOutcome> {
  const { orgId } = job.data;
  const slot = job.id ?? job.data.videoId;
  if (!(await claimOrgSlot(orgId, slot))) {
    await job.moveToDelayed(Date.now() + ORG_BUSY_DELAY_MS, token);
    throw new DelayedError();
  }
  try {
    return await ingestVideo(job.data);
  } finally {
    await releaseOrgSlot(orgId, slot);
  }
}

/**
 * The upload-from-URL worker. It runs inside the API process next to the
 * webhook worker; `index.ts` starts it and drains it on shutdown.
 * `queueName` is overridable so tests use an isolated queue.
 */
export function createIngestWorker({
  queueName = QUEUES.VIDEO_INGEST,
  concurrency = ingestSettings.concurrency,
}: { queueName?: string; concurrency?: number } = {}): Worker<VideoIngestJobData> {
  const worker = new Worker<VideoIngestJobData>(queueName, processIngest, { connection: redis, concurrency });
  worker.on("failed", (job, error) => {
    console.error(`[ingest] Job ${job?.id ?? "?"} crashed`, error);
  });
  worker.on("error", (error) => {
    console.error("[ingest] Worker error", error);
  });
  return worker;
}
