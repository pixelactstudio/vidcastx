import type { JobsOptions } from "bullmq";

/** Attempts per webhook delivery, the first one included. */
export const WEBHOOK_MAX_ATTEMPTS = 8;
/** Delay before the first retry; it doubles after every failure (~1h for the last). */
export const WEBHOOK_RETRY_BASE_DELAY_MS = 30_000;

export const WEBHOOK_JOB_OPTIONS = {
  attempts: WEBHOOK_MAX_ATTEMPTS,
  backoff: { type: "exponential", delay: WEBHOOK_RETRY_BASE_DELAY_MS },
  removeOnComplete: true,
  removeOnFail: { age: 7 * 24 * 60 * 60 },
} satisfies JobsOptions;

/**
 * How long BullMQ waits after failed attempt number `attempt` (1-based),
 * mirroring its `exponential` backoff: `delay * 2^(attempt - 1)`.
 */
export function webhookRetryDelayMs(attempt: number, baseDelayMs: number = WEBHOOK_RETRY_BASE_DELAY_MS): number {
  return baseDelayMs * 2 ** (attempt - 1);
}
