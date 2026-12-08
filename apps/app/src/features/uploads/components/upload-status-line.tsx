import type { UploadItem } from "#app/features/uploads/utils/upload-state";
import { uploadStatusText } from "#app/features/uploads/utils/upload-status";

export function UploadStatusLine({ upload }: { upload: UploadItem }) {
  return (
    <p className={upload.status === "error" ? "text-destructive text-[11px]" : "text-muted-foreground text-[11px]"}>
      {uploadStatusText(upload)}
    </p>
  );
}
