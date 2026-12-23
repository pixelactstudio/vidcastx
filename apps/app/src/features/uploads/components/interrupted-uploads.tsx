import { useRef, useState } from "react";
import { PauseCircle } from "@untitledui/icons";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";

import type { ResumableUpload } from "#app/features/uploads/utils/upload-resume";
import { discardInterrupted, resumeMismatch, resumeUpload } from "#app/features/uploads/api/upload-manager";
import { ACCEPT_ATTRIBUTE } from "#app/features/uploads/utils/upload-request";
import { errorMessage } from "#app/lib/api-error";

function InterruptedUpload({ upload }: { upload: ResumableUpload }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File) {
    const mismatch = resumeMismatch(upload, file);
    if (mismatch) {
      toast.error("This is not the file that was interrupted", { description: mismatch, duration: Infinity });
      return;
    }
    setBusy(true);
    try {
      const id = await resumeUpload(upload, file);
      if (!id) toast.info(`${upload.title} has already finished uploading.`);
    } catch (error) {
      console.error(`could not resume the upload of ${upload.videoId}`, error);
      toast.error(errorMessage(error, "The upload could not be resumed"), { duration: Infinity });
    } finally {
      setBusy(false);
    }
  }

  async function onDiscard() {
    setBusy(true);
    try {
      await discardInterrupted(upload);
    } catch (error) {
      console.error(`could not discard the upload of ${upload.videoId}`, error);
      toast.error(errorMessage(error, "The upload could not be discarded"), { duration: Infinity });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex items-start gap-3 py-2 pr-3 pl-4">
      <PauseCircle className="text-warning size-5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="truncate text-sm font-medium">{upload.title}</p>
        <p className="text-muted-foreground text-xs">Interrupted. Choose {upload.filename} to resume.</p>
        <div className="mt-2 flex gap-2">
          <input
            ref={input}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="hidden"
            aria-label={`Choose ${upload.filename} to resume ${upload.title}`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void onFile(file);
            }}
          />
          <Button variant="outline" size="xs" disabled={busy} onClick={() => input.current?.click()}>
            Resume
          </Button>
          <Button variant="ghost" size="xs" disabled={busy} onClick={() => void onDiscard()}>
            Discard
          </Button>
        </div>
      </div>
    </li>
  );
}

/** Uploads a refresh, a closed tab or a lost connection interrupted: resume with the same file, or discard. */
export function InterruptedUploads({ uploads }: { uploads: readonly ResumableUpload[] }) {
  return uploads.map((upload) => <InterruptedUpload key={upload.videoId} upload={upload} />);
}
