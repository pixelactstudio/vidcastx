import type { DirectUploadStatus } from "#app/features/developers/api/upload-queries";

export const DIRECT_UPLOAD_STATUSES = ["waiting", "completed", "cancelled", "timed_out", "errored"] as const;

/** Each state's name, what it means in the filter, and what to say when no upload is in it. */
export const DIRECT_UPLOAD_STATES = {
  waiting: {
    label: "Waiting",
    description: "The browser has not finished yet",
    none: "No upload is waiting for its file.",
  },
  completed: {
    label: "Completed",
    description: "The video was queued for processing",
    none: "No upload has been finished yet.",
  },
  cancelled: {
    label: "Cancelled",
    description: "Stopped by a person or your server",
    none: "No upload has been cancelled.",
  },
  timed_out: {
    label: "Timed out",
    description: "Not finished before it expired",
    none: "No upload has run out of time.",
  },
  errored: {
    label: "Errored",
    description: "The browser gave up",
    none: "No browser has given up in the middle of an upload.",
  },
} as const satisfies Record<DirectUploadStatus, { label: string; description: string; none: string }>;

/** Only a waiting upload whose URL has not expired can still be cancelled. */
export function canCancelDirectUpload(upload: { status: DirectUploadStatus; expiresAt: Date | string }, now: number) {
  return upload.status === "waiting" && new Date(upload.expiresAt).getTime() > now;
}

export function isDirectUploadStatus(value: string): value is DirectUploadStatus {
  return DIRECT_UPLOAD_STATUSES.some((status) => status === value);
}
