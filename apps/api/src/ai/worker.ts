import type { Job } from "@vidcastx/queue";
import type { VideoAiJobData } from "@vidcastx/queue/types";

import { Worker } from "@vidcastx/queue";
import { QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { processVideoAi } from "./pipeline";

/** Thrown so BullMQ retries the run; the retry repeats only the failed stages. */
export class AiStagesFailedError extends Error {
  constructor(videoId: string, stages: string[]) {
    super(`AI stages failed for ${videoId}: ${stages.join(", ")}`);
    this.name = "AiStagesFailedError";
  }
}

async function processJob(job: Job<VideoAiJobData>): Promise<string> {
  const outcome = await processVideoAi(job.data.videoId, { scope: job.data.scope ?? "all" });
  if (outcome.status === "failed") throw new AiStagesFailedError(job.data.videoId, outcome.failedStages);
  return outcome.status;
}

/**
 * The AI worker. It runs inside the API process (`AI_WORKER_ENABLED`);
 * `index.ts` starts it and drains it on shutdown. `queueName` is
 * overridable so tests use an isolated queue.
 */
export function createAiWorker({
  queueName = QUEUES.VIDEO_AI,
  concurrency = 2,
}: { queueName?: string; concurrency?: number } = {}): Worker<VideoAiJobData> {
  const worker = new Worker<VideoAiJobData>(queueName, processJob, {
    connection: redis,
    concurrency,
    // Transcription of a long video can take minutes; keep the lock alive meanwhile.
    lockDuration: 5 * 60 * 1000,
  });
  worker.on("failed", (job, error) => {
    if (error instanceof AiStagesFailedError) {
      console.warn(`[ai] ${error.message} (attempt ${String(job?.attemptsMade ?? "?")})`);
      return;
    }
    console.error(`[ai] Job ${job?.id ?? "?"} crashed`, error);
  });
  worker.on("error", (error) => {
    console.error("[ai] Worker error", error);
  });
  return worker;
}
