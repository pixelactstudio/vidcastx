import type { UploadItem, UploadStatus } from "#app/features/uploads/utils/upload-state";

/**
 * What a screen reader should hear about the uploads that changed between two snapshots: an upload
 * that started, finished, failed or was cancelled. Progress ticks stay silent. Empty when nothing
 * worth saying happened.
 */
export function uploadAnnouncement(
  previous: ReadonlyMap<string, UploadStatus>,
  uploads: readonly Pick<UploadItem, "id" | "title" | "status" | "error">[],
): string {
  const lines = uploads.flatMap((upload) => {
    const before = previous.get(upload.id);
    if (before === upload.status) return [];
    switch (upload.status) {
      case "uploading": {
        return before === undefined || before === "queued" || before === "creating"
          ? [`Uploading ${upload.title}.`]
          : [];
      }
      case "complete": {
        return [`${upload.title} uploaded. Processing has started.`];
      }
      case "error": {
        return [`${upload.title} failed to upload: ${upload.error ?? "unknown error"}.`];
      }
      case "cancelled": {
        return [`${upload.title} cancelled.`];
      }
      case "queued":
      case "creating": {
        return [];
      }
    }
  });
  return lines.join(" ");
}
