/** How the worker restarts FFmpeg when it exits while the session is still on. */
export interface RestartPolicy {
  /** Failures in a row before the session is reported as errored. */
  maxFailures: number;
  /** Wait before the first restart; it doubles after every further failure. */
  baseDelayMs: number;
  maxDelayMs: number;
  /** A run at least this long was healthy: the next failure counts as the first again. */
  stableAfterMs: number;
}

export const DEFAULT_RESTART_POLICY: RestartPolicy = {
  maxFailures: 5,
  baseDelayMs: 1000,
  maxDelayMs: 15_000,
  stableAfterMs: 30_000,
};

/** Wait before restart number `failures` (1-based): 1 s, 2 s, 4 s… capped. */
export function restartDelayMs(failures: number, policy: RestartPolicy): number {
  return Math.min(policy.baseDelayMs * 2 ** Math.max(0, failures - 1), policy.maxDelayMs);
}

/** Failures in a row after a run that lasted `ranMs`: a long, healthy run resets the count. */
export function failuresAfterRun(previousFailures: number, ranMs: number, policy: RestartPolicy): number {
  return ranMs >= policy.stableAfterMs ? 1 : previousFailures + 1;
}
