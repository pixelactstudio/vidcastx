import { setTimeout as sleep } from "node:timers/promises";

import { MachineApiError } from "@vidcastx/m2m";

/** Waits between attempts at a status report: about five minutes in all, enough for an API restart. */
export const REPORT_RETRY_DELAYS_MS: readonly number[] = [
  1000, 2000, 4000, 8000, 15_000, 30_000, 60_000, 60_000, 60_000, 60_000,
];

/**
 * A report worth sending again: the API was unreachable (fetch throws a
 * `TypeError`), overloaded (429) or failing (5xx, 408). A 404 or 409 is an
 * answer, not an outage, and is never retried.
 */
export function isRetryableReportError(error: unknown): boolean {
  if (error instanceof MachineApiError) return error.status >= 500 || error.status === 429 || error.status === 408;
  return error instanceof TypeError;
}

export interface RetryOptions {
  delaysMs?: readonly number[];
  isRetryable?: (error: unknown) => boolean;
  /** Called before each wait, with the error and the attempt that failed (1-based). */
  onRetry?: (error: unknown, attempt: number) => void;
  wait?: (ms: number) => Promise<unknown>;
}

/** Run `operation`, again after each delay while it fails with a retryable error. */
export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { delaysMs = REPORT_RETRY_DELAYS_MS, isRetryable = isRetryableReportError, onRetry, wait = sleep } = options;
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const delay = delaysMs[attempt - 1];
      if (delay === undefined || !isRetryable(error)) throw error;
      onRetry?.(error, attempt);
      await wait(delay);
    }
  }
}
