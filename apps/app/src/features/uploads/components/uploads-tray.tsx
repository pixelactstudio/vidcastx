import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Progress } from "@vidcastx/ui/components/progress";

import { cancelUpload, retryUpload } from "#app/features/uploads/api/upload-manager";
import { InterruptedUploads } from "#app/features/uploads/components/interrupted-uploads";
import { UploadStatusLine } from "#app/features/uploads/components/upload-status-line";
import { useInterruptedUploads, useLeaveGuard } from "#app/features/uploads/hooks/use-resumable-uploads";
import { useUploadAnnouncement } from "#app/features/uploads/hooks/use-upload-announcement";
import { useUploads } from "#app/features/uploads/hooks/use-uploads";
import { uploadStore } from "#app/features/uploads/stores/upload-store";
import { isActive } from "#app/features/uploads/utils/upload-state";

/** Floating list of this session's uploads, so progress stays visible while browsing. */
export function UploadsTray() {
  const uploads = useUploads();
  const interrupted = useInterruptedUploads();
  useLeaveGuard();
  const announcement = useUploadAnnouncement();
  if (uploads.length === 0 && interrupted.length === 0) {
    return (
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    );
  }
  const anyFinished = uploads.some((upload) => !isActive(upload));

  return (
    <div className="bg-popover text-popover-foreground ring-foreground/10 fixed right-4 bottom-4 z-40 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-3 shadow-lg ring-1">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium">Uploads</p>
        {anyFinished ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              uploadStore.clearFinished();
            }}
          >
            Clear finished
          </Button>
        ) : null}
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      <InterruptedUploads uploads={interrupted} />
      <ul className="flex max-h-64 flex-col gap-3 overflow-y-auto">
        {uploads.map((upload) => (
          <li key={upload.id} className="flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs">{upload.title}</p>
                <UploadStatusLine upload={upload} />
              </div>
              {isActive(upload) ? (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Cancel ${upload.title}`}
                  onClick={() => {
                    cancelUpload(upload.id);
                  }}
                >
                  <X />
                </Button>
              ) : upload.status === "error" ? (
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      retryUpload(upload.id);
                    }}
                  >
                    Retry
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      cancelUpload(upload.id);
                    }}
                  >
                    Discard
                  </Button>
                </div>
              ) : upload.videoId && upload.status === "complete" ? (
                <Link
                  to="/videos/$videoId"
                  params={{ videoId: upload.videoId }}
                  className="text-xs underline underline-offset-4"
                >
                  Open
                </Link>
              ) : null}
            </div>
            {isActive(upload) ? (
              <Progress value={upload.progress} aria-label={`Upload progress of ${upload.title}`} />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
