/**
 * The transcoder reports a failure as `<code>: <message>`. Only the code is
 * trusted: each maps to a message written here, so nothing the worker wrote
 * (FFmpeg output, paths) can reach a client. Unknown codes and uncoded
 * reasons stay "Processing failed".
 */
const TRANSCODER_FAILURE_MESSAGES: Record<string, string> = {
  unreadable_input: "The file could not be read as a video; it may be damaged or in an unsupported format",
  no_video_stream: "The file has no video track",
  input_too_long: "The video is longer than this server accepts",
  input_too_large: "The video is larger than this server accepts",
  insufficient_storage: "The server ran out of disk space while processing",
  timed_out: "Processing took too long and was stopped",
  storage_error: "The server could not read or write the video's files",
};

export const GENERIC_FAILURE_REASON = "Processing failed";

/** Every `failureCode` a failed video can have; clients choose their words and next step by it. */
export const FAILURE_CODES = [
  "unreadable_input",
  "no_video_stream",
  "input_too_long",
  "input_too_large",
  "insufficient_storage",
  "timed_out",
  "storage_error",
  "upload_cancelled",
  "source_unreachable",
  "recording_failed",
  "processing_failed",
] as const;

export type FailureCode = (typeof FAILURE_CODES)[number];

/** The transcoder's code of an `errorReason`, when it is one the API has a message for. */
export function transcoderFailureCode(errorReason: string | null): FailureCode {
  const code = /^([a-z_]+): /.exec(errorReason ?? "")?.[1];
  return FAILURE_CODES.find((known) => known === code && known in TRANSCODER_FAILURE_MESSAGES) ?? "processing_failed";
}

/** The client-safe message for a transcoder's `errorReason`. */
export function transcoderFailureMessage(errorReason: string | null): string {
  return TRANSCODER_FAILURE_MESSAGES[transcoderFailureCode(errorReason)] ?? GENERIC_FAILURE_REASON;
}
