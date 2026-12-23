import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  RefreshCw01,
  SlashCircle01,
  Upload01,
  XClose,
} from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Progress } from "@vidcastx/ui/components/progress";
import { cn } from "@vidcastx/ui/lib/utils";

import type { UploadItem } from "#app/features/uploads/utils/upload-state";
import { cancelUpload, retryUpload } from "#app/features/uploads/api/upload-manager";
import { InterruptedUploads } from "#app/features/uploads/components/interrupted-uploads";
import { UploadStatusLine } from "#app/features/uploads/components/upload-status-line";
import { useInterruptedUploads, useLeaveGuard } from "#app/features/uploads/hooks/use-resumable-uploads";
import { useUploadAnnouncement } from "#app/features/uploads/hooks/use-upload-announcement";
import { useUploads } from "#app/features/uploads/hooks/use-uploads";
import { uploadStore } from "#app/features/uploads/stores/upload-store";
import { isActive } from "#app/features/uploads/utils/upload-state";
import { trayTitle } from "#app/features/uploads/utils/upload-status";
import { useCssHeight } from "#app/lib/use-css-height";

function UploadIcon({ status }: { status: UploadItem["status"] }) {
  if (status === "complete") return <CheckCircle className="text-success size-5 shrink-0" />;
  if (status === "error") return <AlertCircle className="text-destructive size-5 shrink-0" />;
  if (status === "cancelled") return <SlashCircle01 className="text-quaternary size-5 shrink-0" />;
  return <Upload01 className="text-quaternary size-5 shrink-0" />;
}

function UploadActions({ upload }: { upload: UploadItem }) {
  if (upload.status === "complete") {
    return upload.videoId ? (
      <Link
        to="/videos/$videoId"
        params={{ videoId: upload.videoId }}
        aria-label={`Open ${upload.title}`}
        className={buttonVariants({ variant: "ghost", size: "icon-xs" })}
      >
        <ArrowUpRight className="size-4" />
      </Link>
    ) : null;
  }
  return (
    <>
      {upload.status === "error" ? (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Try ${upload.title} again`}
          onClick={() => {
            retryUpload(upload.id);
          }}
        >
          <RefreshCw01 />
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={isActive(upload) ? `Cancel ${upload.title}` : `Remove ${upload.title}`}
        onClick={() => {
          // A running or failed upload also drops its draft; a finished row only leaves the list.
          if (upload.status !== "cancelled") cancelUpload(upload.id);
          if (!isActive(upload)) uploadStore.remove(upload.id);
        }}
      >
        <XClose />
      </Button>
    </>
  );
}

function UploadRow({ upload }: { upload: UploadItem }) {
  return (
    <li className="flex items-start gap-3 py-2 pr-3 pl-4">
      <UploadIcon status={upload.status} />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="truncate text-sm font-medium">{upload.title}</p>
        <UploadStatusLine upload={upload} />
        {isActive(upload) && upload.status !== "queued" ? (
          <Progress
            value={upload.progress}
            aria-label={`Upload progress of ${upload.title}`}
            className="mt-2 *:data-[slot=progress-track]:h-1"
          />
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <UploadActions upload={upload} />
      </div>
    </li>
  );
}

/** Floating list of this session's uploads, so progress stays visible while browsing. It folds to its heading. */
export function UploadsTray() {
  const uploads = useUploads();
  const interrupted = useInterruptedUploads();
  useLeaveGuard();
  const announcement = useUploadAnnouncement();
  const [folded, setFolded] = useState(false);
  const heightRef = useCssHeight("--tray-height", 8);
  const status = (
    <p className="sr-only" role="status" aria-live="polite">
      {announcement}
    </p>
  );
  if (uploads.length === 0 && interrupted.length === 0) return status;
  const anyFinished = uploads.some((upload) => !isActive(upload));

  return (
    <section
      ref={heightRef}
      aria-label="Uploads"
      className="bg-raised border-border-raised text-popover-foreground fixed right-4 bottom-[calc(var(--save-bar-height,0px)+1rem)] z-40 flex w-95 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border shadow-xl md:right-6 md:bottom-[calc(var(--save-bar-height,0px)+1.5rem)]"
    >
      <header className={cn("flex h-12 shrink-0 items-center gap-1 pr-2 pl-4", !folded && "border-b")}>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold tabular-nums">{trayTitle(uploads)}</h2>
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
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={folded ? "Show uploads" : "Fold uploads"}
          aria-expanded={!folded}
          onClick={() => {
            setFolded(!folded);
          }}
        >
          {folded ? <ChevronUp /> : <ChevronDown />}
        </Button>
      </header>
      {status}
      <ul hidden={folded} className="max-h-80 overflow-y-auto py-1">
        <InterruptedUploads uploads={interrupted} />
        {uploads.map((upload) => (
          <UploadRow key={upload.id} upload={upload} />
        ))}
      </ul>
    </section>
  );
}
