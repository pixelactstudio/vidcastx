import type { RestartPolicy } from "../restart-policy";
import { failuresAfterRun, restartDelayMs } from "../restart-policy";

/**
 * How a dropped simulcast target is retried: 2 s, 4 s, 8 s… up to a minute
 * between attempts, and given up (`failed`) after 8 failures in a row,
 * about three minutes of trying. A connection that held for 30 s was
 * healthy, so the next drop starts the count again.
 */
export const SIMULCAST_RETRY_POLICY: RestartPolicy = {
  maxFailures: 8,
  baseDelayMs: 2000,
  maxDelayMs: 60_000,
  stableAfterMs: 30_000,
};

export type RetryDecision = { giveUp: false; failures: number; delayMs: number } | { giveUp: true; failures: number };

/** After a forward that ran `ranMs` and dropped: retry after a delay, or give up. */
export function retryDecision(previousFailures: number, ranMs: number, policy: RestartPolicy): RetryDecision {
  const failures = failuresAfterRun(previousFailures, ranMs, policy);
  if (failures >= policy.maxFailures) return { giveUp: true, failures };
  return { giveUp: false, failures, delayMs: restartDelayMs(failures, policy) };
}
