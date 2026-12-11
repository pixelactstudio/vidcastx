import type { Job } from "@vidcastx/queue";
import type { VideoAiJobData } from "@vidcastx/queue/types";

import { DelayedError, UnrecoverableError, Worker } from "@vidcastx/queue";
import { QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { env } from "../env";
import { emitVideoEvent } from "../modules/v1/videos/events";
import { processVideoAi } from "./pipeline";

/** Thrown so BullMQ retries the run; the retry repeats only the failed stages. */
export class AiStagesFailedError extends Error {
  constructor(videoId: string, stages: string[]) {
    super(`AI stages failed for ${videoId}: ${stages.join(", ")}`);
    this.name = "AiStagesFailedError";
  }
}

/**
 * Times a run is put back for a provider's `Retry-After` before it counts
 * as a normal failed attempt: a provider that rate-limits for good (an
 * exhausted quota answers 429 too) must not hold the run forever.
 */
export const MAX_RATE_LIMITED_WAITS = 5;
/** The longest `Retry-After` honoured; a longer one waits this long. */
const MAX_RETRY_AFTER_MS = 30 * 60 * 1000;

async function processJob(job: Job<VideoAiJobData>, token?: string): Promise<string> {
  const outcome = await processVideoAi(job.data.videoId, { scope: job.data.scope ?? "all" });
  if (outcome.status !== "failed") return outcome.status;

  const error = new AiStagesFailedError(job.data.videoId, outcome.failedStages);
  // A refusal, a bad key or a file that is too large fails the same way every time (AI-25).
  if (outcome.permanent) throw new UnrecoverableError(error.message);

  const waits = job.data.rateLimitedWaits ?? 0;
  if (outcome.retryAfterMs !== null && waits < MAX_RATE_LIMITED_WAITS) {
    // Wait as long as the provider asked, without using up an attempt.
    await job.updateData({ ...job.data, rateLimitedWaits: waits + 1 });
    await job.moveToDelayed(Date.now() + Math.min(outcome.retryAfterMs, MAX_RETRY_AFTER_MS), token);
    throw new DelayedError();
  }
  throw error;
}

/** Whether this failure ends the job: no attempt is left, or it was not to be retried. */
function isFinalFailure(job: Job<VideoAiJobData>, error: Error): boolean {
  return error instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
}

/**
 * The AI worker. It runs inside the API process (`AI_WORKER_ENABLED`);
 * `index.ts` starts it and drains it on shutdown. `queueName` is
 * overridable so tests use an isolated queue. A run that fails for good
 * sends `video.ai.failed`.
 */
export function createAiWorker({
  queueName = QUEUES.VIDEO_AI,
  concurrency = env.AI_WORKER_CONCURRENCY,
}: { queueName?: string; concurrency?: number } = {}): Worker<VideoAiJobData> {
  const worker = new Worker<VideoAiJobData>(queueName, processJob, {
    connection: redis,
    concurrency,
    // Transcription of a long video can take minutes; keep the lock alive meanwhile.
    lockDuration: 5 * 60 * 1000,
  });
  worker.on("failed", (job, error) => {
    if (error instanceof DelayedError) return;
    if (error instanceof AiStagesFailedError || error instanceof UnrecoverableError) {
      console.warn(`[ai] ${error.message} (attempt ${String(job?.attemptsMade ?? "?")})`);
    } else {
      console.error(`[ai] Job ${job?.id ?? "?"} crashed`, error);
    }
    if (job && job.data.scope !== "translations" && isFinalFailure(job, error)) {
      void emitVideoEvent("video.ai.failed", job.data.videoId);
    }
  });
  worker.on("error", (error) => {
    console.error("[ai] Worker error", error);
  });
  return worker;
}
