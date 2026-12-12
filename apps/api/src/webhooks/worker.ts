import type { Job } from "@vidcastx/queue";
import type { WebhookDeliveryJobData } from "@vidcastx/queue/types";

import { DelayedError, UnrecoverableError, Worker } from "@vidcastx/queue";
import { QUEUES } from "@vidcastx/queue/types";
import { WEBHOOK_BACKOFF_TYPE, WEBHOOK_RETRY_BASE_DELAY_MS, webhookRetryDelayMs } from "@vidcastx/queue/webhooks";
import { redis } from "@vidcastx/redis";

import { env } from "../env";
import { attemptDelivery } from "./deliver";

/** How long a delivery waits when its endpoint has no free slot; jittered so waiters do not return together. */
const BUSY_WAIT_MS = 2000;

/** Thrown so BullMQ schedules the next attempt with its backoff. */
export class WebhookAttemptFailedError extends Error {
  constructor(deliveryId: string, attempt: number) {
    super(`Webhook delivery ${deliveryId} attempt ${String(attempt)} failed`);
    this.name = "WebhookAttemptFailedError";
  }
}

function baseDelayOf(job: Job): number {
  const { backoff } = job.opts;
  if (typeof backoff === "number") return backoff;
  return backoff?.delay ?? WEBHOOK_RETRY_BASE_DELAY_MS;
}

async function processDelivery(job: Job<WebhookDeliveryJobData>, token?: string): Promise<string> {
  const attempt = job.attemptsMade + 1;
  const outcome = await attemptDelivery(job.data.deliveryId, {
    attempt,
    maxAttempts: job.opts.attempts ?? 1,
    baseDelayMs: baseDelayOf(job),
  });
  if (outcome === "busy") {
    // The endpoint is at its concurrency limit: wait without using an attempt.
    await job.moveToDelayed(Date.now() + BUSY_WAIT_MS + Math.floor(Math.random() * BUSY_WAIT_MS), token);
    throw new DelayedError();
  }
  if (outcome === "retry") throw new WebhookAttemptFailedError(job.data.deliveryId, attempt);
  if (outcome === "failed") {
    // Final: fail the job in BullMQ too, without another retry.
    throw new UnrecoverableError(`Webhook delivery ${job.data.deliveryId} gave up after attempt ${String(attempt)}`);
  }
  return outcome;
}

/**
 * The webhook delivery worker. It runs inside the API process; `index.ts`
 * starts it and drains it on shutdown. `queueName` is overridable so
 * tests use an isolated queue.
 */
export function createWebhookWorker({
  queueName = QUEUES.WEBHOOK_DELIVERY,
  concurrency = env.WEBHOOK_WORKER_CONCURRENCY,
}: { queueName?: string; concurrency?: number } = {}): Worker<WebhookDeliveryJobData> {
  const worker = new Worker<WebhookDeliveryJobData>(queueName, processDelivery, {
    connection: redis,
    concurrency,
    settings: {
      // Doubling from 30 s, at most an hour apart: about a day of retries in all.
      // BullMQ calls this only for backoff types it does not know itself.
      backoffStrategy: (attemptsMade: number, type?: string) =>
        type === WEBHOOK_BACKOFF_TYPE ? webhookRetryDelayMs(attemptsMade) : 0,
    },
  });
  worker.on("failed", (job, error) => {
    if (
      error instanceof WebhookAttemptFailedError ||
      error instanceof UnrecoverableError ||
      error instanceof DelayedError
    )
      return;
    console.error(`[webhooks] Delivery job ${job?.id ?? "?"} crashed`, error);
  });
  worker.on("error", (error) => {
    console.error("[webhooks] Worker error", error);
  });
  return worker;
}
