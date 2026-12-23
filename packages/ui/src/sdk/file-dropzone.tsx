import type { FileRejection } from "@ui-sdk/react/file-input";
import type { ReactNode } from "react";
import { CloudUploadIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { FileInput, FileInputDropzone, FileInputTrigger } from "@ui-sdk/react/file-input";

import { cn } from "@vidcastx/ui/lib/utils";

export type { FileRejection } from "@ui-sdk/react/file-input";

interface FileDropzoneProps {
  /** Called with the files that passed `accept` and `maxSize`; the zone keeps none of them. */
  onFiles: (files: File[]) => void;
  onReject?: (rejected: FileRejection[]) => void;
  accept?: string | readonly string[];
  multiple?: boolean;
  maxSize?: number;
  disabled?: boolean;
  title: string;
  description?: ReactNode;
  /** The visible text of the button that opens the file picker. */
  buttonLabel: string;
  className?: string;
}

/**
 * A drop zone with a browse button (UI SDK File Input): files can be dropped, pasted while it has
 * focus, or chosen. It hands each batch to `onFiles` and stays empty, so the caller owns the queue.
 */
export function FileDropzone({
  onFiles,
  onReject,
  accept,
  multiple = false,
  maxSize,
  disabled,
  title,
  description,
  buttonLabel,
  className,
}: FileDropzoneProps) {
  return (
    <FileInput
      value={[]}
      accept={accept}
      multiple={multiple}
      maxSize={maxSize}
      disabled={disabled}
      onValueChange={(_value, details) => {
        if (details.added.length > 0) onFiles([...details.added]);
      }}
      onReject={(rejected) => {
        onReject?.(rejected);
      }}
    >
      <FileInputDropzone
        className={cn(
          "bg-background hover:bg-secondary data-dragging:border-brand data-dragging:bg-brand-subtle data-drag-reject:border-destructive data-drag-reject:bg-destructive/5 focus-visible:ring-ring/50 flex flex-col items-center justify-center gap-2 rounded-xl border px-6 py-6 text-center transition-colors outline-none focus-visible:ring-1 data-disabled:opacity-50",
          className,
        )}
      >
        <span className="bg-background text-secondary-foreground flex size-10 items-center justify-center rounded-lg border shadow-xs">
          <HugeiconsIcon icon={CloudUploadIcon} strokeWidth={2} className="size-5" aria-hidden="true" />
        </span>
        <p className="text-sm font-medium">{title}</p>
        {description ? <div className="text-muted-foreground max-w-sm text-xs">{description}</div> : null}
        <FileInputTrigger className="border-input bg-background text-secondary-foreground shadow-skeuomorphic hover:bg-accent focus-visible:ring-ring/50 mt-1 inline-flex h-8 items-center justify-center rounded-md border px-2.5 text-sm font-semibold transition-colors outline-none focus-visible:ring-1 data-disabled:pointer-events-none data-disabled:opacity-50">
          {buttonLabel}
        </FileInputTrigger>
      </FileInputDropzone>
    </FileInput>
  );
}

interface FileDropOverlayProps {
  onFiles: (files: File[]) => void;
  onReject?: (rejected: FileRejection[]) => void;
  accept?: string | readonly string[];
  maxSize?: number;
  disabled?: boolean;
  /** What the overlay says while files are dragged over the window. */
  label: string;
}

/** Takes files dropped anywhere on the page, showing a full-window overlay while they are dragged in. */
export function FileDropOverlay({ onFiles, onReject, accept, maxSize, disabled, label }: FileDropOverlayProps) {
  return (
    <FileInput
      value={[]}
      multiple
      accept={accept}
      maxSize={maxSize}
      disabled={disabled}
      onValueChange={(_value, details) => {
        if (details.added.length > 0) onFiles([...details.added]);
      }}
      onReject={(rejected) => {
        onReject?.(rejected);
      }}
    >
      <FileInputDropzone
        target="document"
        className="bg-background/80 pointer-events-none fixed inset-0 z-50 hidden items-center justify-center p-6 backdrop-blur-sm data-dragging:flex"
      >
        <div className="border-brand bg-background flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-8 py-12 text-center shadow-lg">
          <HugeiconsIcon icon={CloudUploadIcon} strokeWidth={2} className="text-brand size-8" aria-hidden="true" />
          <p className="text-base font-semibold">{label}</p>
        </div>
      </FileInputDropzone>
    </FileInput>
  );
}
