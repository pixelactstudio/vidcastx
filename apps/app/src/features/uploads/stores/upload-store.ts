import type { UploadItem } from "#app/features/uploads/utils/upload-state";
import { addUpload, clearFinished, patchUpload, removeUpload } from "#app/features/uploads/utils/upload-state";

type Listener = () => void;

/**
 * Uploads started in this browser tab. Lives outside React so uploads outlive
 * any dialog; components read it with `useSyncExternalStore`.
 */
function createUploadStore() {
  let uploads: UploadItem[] = [];
  const listeners = new Set<Listener>();

  function update(next: UploadItem[]) {
    uploads = next;
    for (const listener of listeners) listener();
  }

  return {
    getSnapshot: (): UploadItem[] => uploads,
    subscribe: (listener: Listener): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add: (item: UploadItem) => {
      update(addUpload(uploads, item));
    },
    patch: (id: string, patch: Partial<UploadItem>) => {
      update(patchUpload(uploads, id, patch));
    },
    remove: (id: string) => {
      update(removeUpload(uploads, id));
    },
    clearFinished: () => {
      update(clearFinished(uploads));
    },
  };
}

export const uploadStore = createUploadStore();
export { createUploadStore };
