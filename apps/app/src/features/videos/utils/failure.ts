import type { VideoDetail } from "#app/features/videos/types";

export interface Failure {
  title: string;
  text: string;
  /** What gets the video going again: a new file, or another run over the one the server has. */
  action: "replace" | "retry";
}

type FailureCode = NonNullable<VideoDetail["failureCode"]>;

const FAILURES = {
  unreadable_input: {
    title: "The file could not be read as a video",
    text: "It may be damaged or in an unsupported format. Replace it with a file that plays on your computer.",
    action: "replace",
  },
  no_video_stream: {
    title: "The file has no video track",
    text: "Processing stopped. Replace the file with one that has a picture. The ID, the links and the captions stay.",
    action: "replace",
  },
  input_too_long: {
    title: "The film is longer than the server allows",
    text: "Processing stopped. Replace the file with a shorter one. The ID, the links and the captions stay.",
    action: "replace",
  },
  input_too_large: {
    title: "The file is larger than the server allows",
    text: "Processing stopped. Replace the file with a smaller one. The ID, the links and the captions stay.",
    action: "replace",
  },
  upload_cancelled: {
    title: "The upload was cancelled",
    text: "Replace the file to try again. The ID and the links stay.",
    action: "replace",
  },
  source_unreachable: {
    title: "The file could not be fetched",
    text: "The server could not download it from its address. Replace it with a file from your computer.",
    action: "replace",
  },
  insufficient_storage: {
    title: "The server ran out of disk space while processing",
    text: "Your file is safe. Make room on the server, then try again.",
    action: "retry",
  },
  timed_out: { title: "Processing took too long", text: "Your file is safe. Try again.", action: "retry" },
  storage_error: {
    title: "The server could not reach its storage",
    text: "Your file is safe. Try again.",
    action: "retry",
  },
  recording_failed: {
    title: "The recording could not be saved",
    text: "Try again. If it fails again, upload the file.",
    action: "retry",
  },
  processing_failed: { title: "Processing failed", text: "Your file is safe. Try again.", action: "retry" },
} as const satisfies Record<FailureCode, Failure>;

/** What to say about a failed video, and the one button that helps. */
export function failureOf(video: Pick<VideoDetail, "failureCode" | "failureReason">): Failure {
  const code = video.failureCode ?? "processing_failed";
  const failure: Failure = FAILURES[code];
  // Nothing was classified, so the transcoder's own words are all there is to go on.
  return code === "processing_failed" && video.failureReason ? { ...failure, text: video.failureReason } : failure;
}
