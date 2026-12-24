import { useEffect, useRef, useState } from "react";

import type { UploadStatus } from "#app/features/uploads/utils/upload-state";
import { useUploads } from "#app/features/uploads/hooks/use-uploads";
import { uploadAnnouncement } from "#app/features/uploads/utils/upload-announcement";

/** The latest news about this tab's uploads, for a polite live region. */
export function useUploadAnnouncement(): string {
  const uploads = useUploads();
  const previous = useRef<ReadonlyMap<string, UploadStatus>>(new Map());
  const [message, setMessage] = useState("");
  useEffect(() => {
    const next = uploadAnnouncement(previous.current, uploads);
    previous.current = new Map(uploads.map((upload) => [upload.id, upload.status]));
    if (next) setMessage(next);
  }, [uploads]);
  return message;
}
