/**
 * Stable codes for why a source could not become a video. The transcoder
 * reports them to the API (`errorReason` starts with the code), which turns
 * them into a message a client may see.
 */
export const INPUT_FAILURE_CODES = [
  /** FFmpeg cannot read the file: not media, truncated, or a codec it does not know. */
  "unreadable_input",
  /** The file holds no picture (audio only, subtitles…). */
  "no_video_stream",
  /** Longer than the worker's TRANSCODE_MAX_DURATION_SECONDS. */
  "input_too_long",
  /** Bigger than the worker's size, resolution or stream-count limits. */
  "input_too_large",
] as const;

export type InputFailureCode = (typeof INPUT_FAILURE_CODES)[number];

/**
 * The source itself is the problem: running the job again cannot help, so
 * the job fails at once instead of retrying.
 */
export class MediaInputError extends Error {
  readonly code: InputFailureCode;

  constructor(code: InputFailureCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "MediaInputError";
    this.code = code;
  }
}
