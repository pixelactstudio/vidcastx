import type { JobsOptions } from "bullmq";

/**
 * Attempts per webhook delivery, the first one included: with the delays
 * below the last one is about 24 hours after the first, so a receiver that
 * is down for a day loses no event.
 */
export const WEBHOOK_MAX_ATTEMPTS = 31;
/** Delay before the first retry; it doubles after every failure up to `WEBHOOK_MAX_RETRY_DELAY_MS`. */
export const WEBHOOK_RETRY_BASE_DELAY_MS = 30_000;
/** The longest wait between two attempts. */
export const WEBHOOK_MAX_RETRY_DELAY_MS = 60 * 60 * 1000;
/** The BullMQ backoff type the webhook worker computes with `webhookRetryDelayMs`. */
export const WEBHOOK_BACKOFF_TYPE = "webhook";

export const WEBHOOK_JOB_OPTIONS = {
  attempts: WEBHOOK_MAX_ATTEMPTS,
  backoff: { type: WEBHOOK_BACKOFF_TYPE, delay: WEBHOOK_RETRY_BASE_DELAY_MS },
  removeOnComplete: true,
  removeOnFail: { age: 7 * 24 * 60 * 60 },
} satisfies JobsOptions;

/**
 * How long to wait after failed attempt number `attempt` (1-based):
 * `delay * 2^(attempt - 1)`, at most an hour.
 */
export function webhookRetryDelayMs(attempt: number, baseDelayMs: number = WEBHOOK_RETRY_BASE_DELAY_MS): number {
  return Math.min(baseDelayMs * 2 ** (attempt - 1), WEBHOOK_MAX_RETRY_DELAY_MS);
}

/**
 * When a delivery that keeps failing is tried for the last time, given its next attempt and the
 * attempts already made. An estimate: attempts can start later while the queue is busy.
 */
export function webhookFinalAttemptAt(nextAttemptAt: Date, attemptsMade: number): Date {
  let at = nextAttemptAt.getTime();
  for (let attempt = attemptsMade + 1; attempt < WEBHOOK_MAX_ATTEMPTS; attempt += 1) at += webhookRetryDelayMs(attempt);
  return new Date(at);
}
