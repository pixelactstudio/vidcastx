import type { Job } from "@vidcastx/queue";
import type { VideoIngestJobData } from "@vidcastx/queue/types";

import { Worker } from "@vidcastx/queue";
import { QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import type { IngestOutcome } from "./ingest";
import { ingestVideo } from "./ingest";

async function processIngest(job: Job<VideoIngestJobData>): Promise<IngestOutcome> {
  return ingestVideo(job.data);
}

/**
 * The upload-from-URL worker. It runs inside the API process next to the
 * webhook worker; `index.ts` starts it and drains it on shutdown.
 * `queueName` is overridable so tests use an isolated queue.
 */
export function createIngestWorker({
  queueName = QUEUES.VIDEO_INGEST,
  concurrency = 2,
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
