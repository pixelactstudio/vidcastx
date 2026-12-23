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
        <span className="bg-raised text-icon border-border flex size-10 items-center justify-center rounded-md border shadow-xs">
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
  /** A second line under it, such as the formats taken. */
  description?: ReactNode;
  /** Where it lies: the whole window unless this narrows it to a part, such as beside a sidebar. */
  className?: string;
}

/** Takes files dropped anywhere on the page, marking where they land while they are dragged in. */
export function FileDropOverlay({
  onFiles,
  onReject,
  accept,
  maxSize,
  disabled,
  label,
  description,
  className,
}: FileDropOverlayProps) {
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
        className={cn(
          "bg-background/80 border-brand pointer-events-none fixed inset-4 z-50 hidden items-center justify-center rounded-xl border-2 p-6 data-dragging:flex",
          className,
        )}
      >
        <div className="bg-raised border-border-raised flex max-w-md flex-col items-center gap-1 rounded-xl border px-8 py-6 text-center shadow-xl">
          <span className="bg-background text-icon border-border mb-2 flex size-10 items-center justify-center rounded-md border shadow-xs">
            <UploadCloud02 className="size-5" />
          </span>
          <p className="text-base font-semibold">{label}</p>
          {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
        </div>
      </FileInputDropzone>
    </FileInput>
  );
}
