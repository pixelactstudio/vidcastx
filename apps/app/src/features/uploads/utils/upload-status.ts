import type { UploadItem } from "#app/features/uploads/utils/upload-state";
import { isActive } from "#app/features/uploads/utils/upload-state";

/** One line describing where an upload is. */
export function uploadStatusText(upload: Pick<UploadItem, "status" | "progress" | "error">): string {
  switch (upload.status) {
    case "queued": {
      return "Waiting for the uploads ahead of it";
    }
    case "creating": {
      return "Preparing...";
    }
    case "uploading": {
      return `Uploading ${String(upload.progress)}%`;
    }
    case "complete": {
      return "Uploaded. Processing has started.";
    }
    case "cancelled": {
      return "Cancelled";
    }
    case "error": {
      return upload.error ?? "The upload failed";
    }
  }
}

/** The upload tray's heading: how far the queue is, or how much of it is done. */
export function trayTitle(uploads: readonly Pick<UploadItem, "status">[]): string {
  const total = uploads.length;
  if (total === 0) return "Uploads";
  if (!uploads.some((upload) => isActive(upload))) return `${String(total)} upload${total === 1 ? "" : "s"} finished`;
  const transferring = uploads.filter((upload) => upload.status === "creating" || upload.status === "uploading").length;
  return `Uploading ${String(Math.max(1, transferring))} of ${String(total)}`;
}
