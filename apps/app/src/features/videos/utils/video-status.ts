import type { Status } from "#app/components/status-badge";

/** Every status a video moves through, in pipeline order. */
export const VIDEO_STATUSES = ["draft", "uploaded", "queued", "dispatched", "processing", "ready", "failed"] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

export const STATUS_LABELS = {
  draft: "Draft",
  uploaded: "Uploaded",
  queued: "Queued",
  dispatched: "Starting",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
} as const satisfies Record<VideoStatus, Status>;

/** The statuses the server is still working on. */
const IN_FLIGHT: ReadonlySet<VideoStatus> = new Set(["uploaded", "queued", "dispatched", "processing"]);

/** Statuses where the server is still working on the video, so the UI should keep refreshing. */
export function isInFlight(status: VideoStatus): boolean {
  return IN_FLIGHT.has(status);
}

export const STATUS_POLL_INTERVAL_MS = 4000;

/**
 * TanStack Query `refetchInterval` for anything that lists videos: poll while
 * at least one is still processing, stop once they have all settled.
 */
export function pollWhileProcessing(statuses: readonly VideoStatus[] | undefined): number | false {
  return statuses?.some((status) => isInFlight(status)) ? STATUS_POLL_INTERVAL_MS : false;
}

/** The same for the video on screen, which also waits for a draft's file to reach the server. */
export function pollWhileUnfinished(statuses: readonly VideoStatus[]): number | false {
  return statuses.includes("draft") ? STATUS_POLL_INTERVAL_MS : pollWhileProcessing(statuses);
}
