/** Every status a video moves through, in pipeline order. */
export const VIDEO_STATUSES = ["draft", "uploaded", "queued", "dispatched", "processing", "ready", "failed"] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

export const STATUS_LABELS: Record<VideoStatus, string> = {
  draft: "Draft",
  uploaded: "Uploaded",
  queued: "Queued",
  dispatched: "Starting",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
};

export type StatusTone = "neutral" | "progress" | "success" | "danger";

const TONES: Record<VideoStatus, StatusTone> = {
  draft: "neutral",
  uploaded: "progress",
  queued: "progress",
  dispatched: "progress",
  processing: "progress",
  ready: "success",
  failed: "danger",
};

export function statusTone(status: VideoStatus): StatusTone {
  return TONES[status];
}

/** Statuses where the server is still working on the video, so the UI should keep refreshing. */
export function isInFlight(status: VideoStatus): boolean {
  return TONES[status] === "progress";
}

export const STATUS_POLL_INTERVAL_MS = 4000;

/**
 * TanStack Query `refetchInterval` for anything that lists videos: poll while
 * at least one is still processing, stop once they have all settled.
 */
export function pollWhileProcessing(statuses: readonly VideoStatus[] | undefined): number | false {
  return statuses?.some((status) => isInFlight(status)) ? STATUS_POLL_INTERVAL_MS : false;
}
