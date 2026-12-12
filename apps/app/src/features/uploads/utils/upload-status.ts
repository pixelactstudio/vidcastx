import type { UploadItem } from "#app/features/uploads/utils/upload-state";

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
