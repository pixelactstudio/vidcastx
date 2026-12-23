import { toast } from "sonner";

import type { ResumableUpload } from "#app/features/uploads/utils/upload-resume";
import { resumeMismatch, resumeUpload } from "#app/features/uploads/api/upload-manager";
import { errorMessage } from "#app/lib/api-error";

/** Goes on with an interrupted upload using the file the person chose, and says why when it cannot. */
export async function resumeFromFile(upload: ResumableUpload, file: File): Promise<void> {
  const mismatch = resumeMismatch(upload, file);
  if (mismatch) {
    toast.error("This is not the file that was interrupted", { description: mismatch, duration: Infinity });
    return;
  }
  try {
    const id = await resumeUpload(upload, file);
    if (!id) toast.info(`${upload.title} has already finished uploading.`);
  } catch (error) {
    console.error(`could not resume the upload of ${upload.videoId}`, error);
    toast.error(errorMessage(error, "The upload could not be resumed"), { duration: Infinity });
  }
}
