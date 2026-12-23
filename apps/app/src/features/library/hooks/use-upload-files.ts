import { toast } from "sonner";

import { countLabel, ROOT_LABEL } from "#app/features/library/utils/browse";
import { startUpload, titleFromFilename, validateUploadFile } from "#app/features/uploads";
import { useInvalidateVideos } from "#app/features/videos";

interface UploadTarget {
  folderId: string | null;
  /** `null` is the library itself. */
  folderName: string | null;
  visibility: "private" | "public";
}

/** Uploads files that were dropped or chosen outside the upload dialog, each named after its file. */
export function useUploadFiles({ folderId, folderName, visibility }: UploadTarget) {
  const refreshVideos = useInvalidateVideos();

  return (files: File[]) => {
    const accepted = files.filter((file) => validateUploadFile(file) === null);
    for (const file of accepted) {
      startUpload({
        file,
        title: titleFromFilename(file.name),
        folderId,
        visibility,
        onSettled: () => {
          void refreshVideos();
        },
      });
    }
    if (accepted.length > 0) {
      toast.success(`Uploading ${countLabel(accepted.length, "video")} to ${folderName ?? ROOT_LABEL}`, {
        description: "Their progress shows in the corner. You can keep working.",
      });
    }
    const skipped = files.filter((file) => !accepted.includes(file));
    if (skipped.length > 0) {
      toast.error(
        skipped.length === 1
          ? "1 file is not a video and was skipped"
          : `${skipped.length.toLocaleString("en-US")} files are not a video and were skipped`,
        { description: skipped.map((file) => file.name).join(", "), duration: Infinity },
      );
    }
  };
}
