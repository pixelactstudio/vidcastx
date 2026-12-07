import { useSyncExternalStore } from "react";

import type { UploadItem } from "#app/features/uploads/utils/upload-state";
import { uploadStore } from "#app/features/uploads/stores/upload-store";

const NO_UPLOADS: UploadItem[] = [];

export function useUploads(): UploadItem[] {
  return useSyncExternalStore(uploadStore.subscribe, uploadStore.getSnapshot, () => NO_UPLOADS);
}

export function useUpload(id: string | null): UploadItem | undefined {
  return useUploads().find((upload) => upload.id === id);
}
