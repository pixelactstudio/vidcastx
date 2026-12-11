import { useEffect, useSyncExternalStore } from "react";

import type { ResumableUpload } from "#app/features/uploads/utils/upload-resume";
import { useUploads } from "#app/features/uploads/hooks/use-uploads";
import { resumableStore } from "#app/features/uploads/stores/resumable-store";
import { interruptedUploads, shouldWarnBeforeLeaving } from "#app/features/uploads/utils/upload-resume";
import { isActive } from "#app/features/uploads/utils/upload-state";

/** Uploads this browser started and did not finish, which no upload of this tab is working on. */
export function useInterruptedUploads(): ResumableUpload[] {
  const remembered = useSyncExternalStore(
    resumableStore.subscribe,
    resumableStore.getSnapshot,
    resumableStore.getServerSnapshot,
  );
  const uploads = useUploads();
  const busy = new Set(
    uploads.flatMap((upload) => (upload.videoId && upload.status !== "cancelled" ? [upload.videoId] : [])),
  );
  return interruptedUploads(remembered, busy);
}

/** Asks the browser to confirm before the page closes while an upload of this tab runs. */
export function useLeaveGuard(): void {
  const uploads = useUploads();
  const warn = shouldWarnBeforeLeaving(uploads.filter((upload) => isActive(upload)).map((upload) => upload.status));
  useEffect(() => {
    if (!warn) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // Browsers show their own text; preventDefault is what asks them to confirm.
      event.preventDefault();
    };
    globalThis.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      globalThis.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [warn]);
}
