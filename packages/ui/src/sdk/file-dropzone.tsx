import type { FileRejection } from "@ui-sdk/react/file-input";
import type { ReactNode } from "react";
import { FileInput, FileInputDropzone, FileInputTrigger } from "@ui-sdk/react/file-input";
import { UploadCloud02 } from "@untitledui/icons";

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
  /** What follows the button in the sentence, e.g. "or drop them here". */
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
          "bg-background data-dragging:border-brand data-dragging:ring-brand data-drag-reject:border-invalid focus-visible:ring-ring flex flex-col items-center justify-center gap-3 rounded-xl border px-6 py-4 text-center transition-colors outline-none focus-visible:ring-2 data-disabled:opacity-50 data-dragging:ring-1 data-dragging:ring-inset",
          className,
        )}
      >
        <span className="bg-raised text-icon border-border shadow-xs flex size-10 items-center justify-center rounded-md border">
          <UploadCloud02 className="size-5" />
        </span>
        <div className="flex flex-col items-center gap-1">
          <p className="text-muted-foreground text-sm">
            <FileInputTrigger className="text-brand-secondary focus-visible:ring-ring cursor-pointer rounded-xs font-semibold outline-none hover:underline focus-visible:ring-2 data-disabled:pointer-events-none">
              {buttonLabel}
            </FileInputTrigger>{" "}
            {title}
          </p>
          {description ? <div className="text-muted-foreground max-w-sm text-xs">{description}</div> : null}
        </div>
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
          <UploadCloud02 className="text-brand size-8" />
          <p className="text-base font-semibold">{label}</p>
        </div>
      </FileInputDropzone>
    </FileInput>
  );
}
