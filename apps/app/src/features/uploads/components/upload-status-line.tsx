import type { UploadItem } from "#app/features/uploads/utils/upload-state";
import { uploadStatusText } from "#app/features/uploads/utils/upload-status";

export function UploadStatusLine({ upload }: { upload: UploadItem }) {
  return (
    <p className={upload.status === "error" ? "text-destructive text-xs" : "text-muted-foreground text-xs"}>
      {uploadStatusText(upload)}
    </p>
  );
}
