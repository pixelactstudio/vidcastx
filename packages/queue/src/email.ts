import type { JobsOptions } from "bullmq";

/** Attempts per email, the first one included. */
export const EMAIL_MAX_ATTEMPTS = 6;
/** Delay before the first retry; it doubles after every failure (15 s, 30 s, … 4 min: about 8 minutes in all). */
export const EMAIL_RETRY_BASE_DELAY_MS = 15_000;

/**
 * A provider outage or a rate limit is usually over within minutes, and a
 * verification or reset link that arrives much later is no longer useful.
 * Failed jobs hold the message (and its one-time link), so they are kept
 * only a day.
 */
export const EMAIL_JOB_OPTIONS = {
  attempts: EMAIL_MAX_ATTEMPTS,
  backoff: { type: "exponential", delay: EMAIL_RETRY_BASE_DELAY_MS },
  removeOnComplete: true,
  removeOnFail: { age: 24 * 60 * 60 },
} satisfies JobsOptions;
