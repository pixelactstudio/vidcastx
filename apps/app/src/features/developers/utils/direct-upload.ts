import type { DirectUploadStatus } from "#app/features/developers/api/upload-queries";

export const DIRECT_UPLOAD_STATUSES = ["waiting", "completed", "cancelled", "timed_out", "errored"] as const;

const LABELS: Record<DirectUploadStatus, string> = {
  waiting: "Waiting",
  completed: "Completed",
  cancelled: "Cancelled",
  timed_out: "Timed out",
  errored: "Errored",
};

export function directUploadLabel(status: DirectUploadStatus): string {
  return LABELS[status];
}

/** Only a waiting upload whose URL has not expired can still be cancelled. */
export function canCancelDirectUpload(upload: { status: DirectUploadStatus; expiresAt: Date | string }, now: number) {
  return upload.status === "waiting" && new Date(upload.expiresAt).getTime() > now;
}

export function isDirectUploadStatus(value: string): value is DirectUploadStatus {
  return DIRECT_UPLOAD_STATUSES.some((status) => status === value);
}

/** How many pages `total` uploads fill. */
export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
