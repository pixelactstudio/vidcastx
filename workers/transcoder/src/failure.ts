import { UnrecoverableError } from "bullmq";

/** The slice of a BullMQ job needed to decide whether retries are exhausted. */
interface RetryState {
  id?: string | undefined;
  /** Failed attempts so far — the attempt currently running is not counted yet. */
  attemptsMade: number;
  opts: { attempts?: number | undefined };
}

/** True when BullMQ will not run this job again after the current attempt fails. */
export function isFinalAttempt(job: RetryState, error: unknown): boolean {
  if (error instanceof UnrecoverableError) return true;
  return job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Report a failed job to the API, but only once retries are exhausted so the
 * video stays `processing` between attempts. Never throws: a failing status
 * call is logged next to the original error so the caller can rethrow the
 * original and BullMQ records the real cause.
 */
export async function reportFailure(
  job: RetryState,
  error: unknown,
  notify: (errorReason: string) => Promise<void>,
): Promise<void> {
  if (!isFinalAttempt(job, error)) return;

  try {
    await notify(describeError(error));
  } catch (notifyError) {
    console.error(`[Job ${job.id ?? "?"}] Could not report failure to the API:`, notifyError);
    console.error(`[Job ${job.id ?? "?"}] Original error:`, error);
  }
}
