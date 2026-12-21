import type { DirectUploadStatus } from "#app/features/developers/api/upload-queries";

export const DIRECT_UPLOAD_STATUSES = ["waiting", "completed", "cancelled", "timed_out", "errored"] as const;

const LABELS: Record<DirectUploadStatus, string> = {
  waiting: "Waiting",
  completed: "Asset created",
  cancelled: "Cancelled",
  timed_out: "Timed out",
  errored: "Errored",
};

export function directUploadLabel(status: DirectUploadStatus): string {
  return LABELS[status];
}

const BADGE_VARIANTS: Record<DirectUploadStatus, "warning" | "success" | "secondary" | "destructive"> = {
  waiting: "warning",
  completed: "success",
  cancelled: "secondary",
  timed_out: "secondary",
  errored: "destructive",
};

/** The badge's colour; its label says "Waiting for file" where the filter says "Waiting". */
export function directUploadBadge(status: DirectUploadStatus) {
  const variant = BADGE_VARIANTS[status];
  return { label: status === "waiting" ? "Waiting for file" : directUploadLabel(status), variant };
}

/** Only a waiting upload whose URL has not expired can still be cancelled. */
export function canCancelDirectUpload(upload: { status: DirectUploadStatus; expiresAt: Date | string }, now: number) {
  return upload.status === "waiting" && new Date(upload.expiresAt).getTime() > now;
}

export function isDirectUploadStatus(value: string): value is DirectUploadStatus {
  return DIRECT_UPLOAD_STATUSES.some((status) => status === value);
}
