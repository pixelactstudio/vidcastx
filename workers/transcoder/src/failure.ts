import type { InputFailureCode } from "@vidcastx/worker-kit/ffmpeg/errors";
import { UnrecoverableError } from "bullmq";

import { MediaInputError } from "@vidcastx/worker-kit/ffmpeg/errors";
import { MediaToolError } from "@vidcastx/worker-kit/ffmpeg/run";

/** The slice of a BullMQ job needed to decide whether retries are exhausted. */
interface RetryState {
  id?: string | undefined;
  /** Failed attempts so far — the attempt currently running is not counted yet. */
  attemptsMade: number;
  opts: { attempts?: number | undefined };
}

/**
 * Why a transcode failed, as a stable code. The input codes mean the file is
 * the problem; the others are this machine's or the network's.
 */
export type FailureCode = InputFailureCode | "insufficient_storage" | "timed_out" | "storage_error" | "internal";

/**
 * What the API is told: `<code>: <message>`, short and safe for a client to
 * see. The detail (FFmpeg's stderr, paths) only goes to the worker's log.
 */
const FAILURE_MESSAGES: Record<FailureCode, string> = {
  unreadable_input: "The file could not be read as a video; it may be damaged or in an unsupported format",
  no_video_stream: "The file has no video track",
  input_too_long: "The video is longer than this server accepts",
  input_too_large: "The video is larger than this server accepts",
  insufficient_storage: "The server ran out of disk space while processing",
  timed_out: "Processing took too long and was stopped",
  storage_error: "The server could not read or write the video's files",
  internal: "Processing failed on the server",
};

export interface ClassifiedFailure {
  code: FailureCode;
  /** Running the job again cannot help: fail now instead of retrying. */
  permanent: boolean;
}

/** There is not enough scratch space for this source; another job may free some, so it is retried. */
export class InsufficientStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InsufficientStorageError";
  }
}

/** FFmpeg's words for a file it cannot decode: the input, not the machine, is at fault. */
const UNREADABLE_INPUT_PATTERN =
  /Invalid data found when processing input|moov atom not found|Decoder \(codec [^)]*\) not found|could not find codec parameters|Unsupported codec|Error while decoding stream|corrupt/i;
const NO_SPACE_PATTERN = /No space left on device/i;

function classifyToolError(error: MediaToolError): ClassifiedFailure {
  switch (error.failure) {
    case "timeout": {
      // The budget scales with the duration: the same input would run out of it again.
      return { code: "timed_out", permanent: true };
    }
    case "stalled": {
      // A stall can be a slow disk or a stuck network mount: worth another attempt.
      return { code: "timed_out", permanent: false };
    }
    case "exit": {
      if (NO_SPACE_PATTERN.test(error.stderrTail)) return { code: "insufficient_storage", permanent: false };
      if (UNREADABLE_INPUT_PATTERN.test(error.stderrTail)) return { code: "unreadable_input", permanent: true };
      return { code: "internal", permanent: false };
    }
    case "aborted":
    case "spawn": {
      return { code: "internal", permanent: false };
    }
  }
}

function hasCode(error: Error): error is Error & { code: unknown } {
  return "code" in error;
}

/** Sort an error into a failure code, and decide whether retrying could help. */
export function classifyFailure(error: unknown): ClassifiedFailure {
  if (error instanceof MediaInputError) return { code: error.code, permanent: true };
  if (error instanceof MediaToolError) return classifyToolError(error);
  if (error instanceof InsufficientStorageError) return { code: "insufficient_storage", permanent: false };
  if (error instanceof Error && hasCode(error) && error.code === "ENOSPC") {
    return { code: "insufficient_storage", permanent: false };
  }
  // The AWS SDK's errors carry `$metadata`: S3 or MinIO refused or failed a request.
  if (error instanceof Error && "$metadata" in error) return { code: "storage_error", permanent: false };
  return { code: "internal", permanent: false };
}

/** The `errorReason` sent to the API: `<code>: <client-safe message>`. */
export function failureReason(error: unknown): string {
  const { code } = classifyFailure(error);
  return `${code}: ${FAILURE_MESSAGES[code]}`;
}

/** True when BullMQ will not run this job again after the current attempt fails. */
export function isFinalAttempt(job: RetryState, error: unknown): boolean {
  if (error instanceof UnrecoverableError) return true;
  if (classifyFailure(error).permanent) return true;
  return job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
}

/**
 * The error to hand BullMQ: a permanent failure becomes an `UnrecoverableError`
 * so the job is not retried (a corrupt 20 GB upload is not downloaded three
 * times); anything else is rethrown as it is.
 */
export function errorForQueue(error: unknown): unknown {
  const failure = classifyFailure(error);
  if (!failure.permanent) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new UnrecoverableError(`${failure.code}: ${message}`);
}

/**
 * Report a failed job to the API, but only once retries are exhausted (or
 * the failure is permanent) so the video stays `processing` between
 * attempts. Never throws: a failing status call is logged next to the
 * original error so the caller can rethrow the original and BullMQ records
 * the real cause.
 */
export async function reportFailure(
  job: RetryState,
  error: unknown,
  notify: (errorReason: string) => Promise<void>,
): Promise<void> {
  if (!isFinalAttempt(job, error)) return;

  try {
    await notify(failureReason(error));
  } catch (notifyError) {
    console.error(`[Job ${job.id ?? "?"}] Could not report failure to the API:`, notifyError);
    console.error(`[Job ${job.id ?? "?"}] Original error:`, error);
  }
}
