import { useState } from "react";
import { File06 } from "@untitledui/icons";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { FileDropzone } from "@vidcastx/ui/sdk/file-dropzone";

import { DialogCancel } from "#app/components/dialog-parts";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUploadCaptions } from "#app/features/videos/api/video-mutations";
import { ChosenFile } from "#app/features/videos/components/chosen-file";
import {
  CaptionUploadSchema,
  captionUploadBody,
  MAX_CAPTIONS_BYTES,
} from "#app/features/videos/validator/caption-schema";
import { errorMessage } from "#app/lib/api-error";

/** Upload a WebVTT or SRT file for a language; it replaces the track in that language. */
function UploadCaptionsForm({ videoId, onDone }: { videoId: string; onDone: () => void }) {
  const upload = useUploadCaptions(videoId);
  const [file, setFile] = useState<File | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { language: "", label: "" },
    validators: { onSubmit: CaptionUploadSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      if (!file) {
        setSubmitError("Choose a WebVTT (.vtt) or SubRip (.srt) file");
        return;
      }
      if (file.size > MAX_CAPTIONS_BYTES) {
        setSubmitError("The file is larger than 1 MB");
        return;
      }
      try {
        await upload.mutateAsync(captionUploadBody(value, await file.text(), file.name));
        onDone();
      } catch (error) {
        // useUploadCaptions already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not upload the captions"));
      }
    },
  });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {file ? (
        <ChosenFile
          file={file}
          icon={File06}
          onRemove={() => {
            setFile(null);
          }}
        />
      ) : (
        <FileDropzone
          accept=".vtt,.srt,text/vtt,application/x-subrip"
          title="or drop it here"
          description="WebVTT or SubRip (.vtt, .srt), up to 1 MB"
          buttonLabel="Choose a file"
          onFiles={([chosen]) => {
            setFile(chosen ?? null);
            setSubmitError(null);
          }}
          onReject={() => {
            setSubmitError("Choose a WebVTT (.vtt) or SubRip (.srt) file");
          }}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
        <form.AppField name="language">
          {(field) => (
            <field.TextField label="Language" placeholder="en" description="A code such as en, es or pt-BR." />
          )}
        </form.AppField>
        <form.AppField name="label">
          {(field) => <field.TextField label="Name (optional)" placeholder="English" />}
        </form.AppField>
      </div>
      <FormError message={submitError} />
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Uploading…">Upload captions</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

interface DialogProps {
  videoId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function UploadCaptionsDialog({ videoId, open, onOpenChange }: DialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload captions</DialogTitle>
          <DialogDescription>
            If the video already has captions in that language, the file replaces them.
          </DialogDescription>
        </DialogHeader>
        <UploadCaptionsForm
          videoId={videoId}
          onDone={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
