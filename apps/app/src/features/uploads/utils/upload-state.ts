export type UploadStatus = "queued" | "creating" | "uploading" | "complete" | "error" | "cancelled";

export interface UploadItem {
  id: string;
  filename: string;
  title: string;
  status: UploadStatus;
  /** 0 to 100. */
  progress: number;
  videoId: string | null;
  error: string | null;
}

export function addUpload(uploads: readonly UploadItem[], item: UploadItem): UploadItem[] {
  return [item, ...uploads];
}

export function patchUpload(uploads: readonly UploadItem[], id: string, patch: Partial<UploadItem>): UploadItem[] {
  return uploads.map((upload) => (upload.id === id ? { ...upload, ...patch } : upload));
}

export function removeUpload(uploads: readonly UploadItem[], id: string): UploadItem[] {
  return uploads.filter((upload) => upload.id !== id);
}

export function isActive(item: Pick<UploadItem, "status">): boolean {
  return item.status === "queued" || item.status === "creating" || item.status === "uploading";
}

/** Drops everything that has finished one way or another. */
export function clearFinished(uploads: readonly UploadItem[]): UploadItem[] {
  return uploads.filter((upload) => isActive(upload));
}

/** Clamp a Uppy progress value into 0 to 100. */
export function toPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}
