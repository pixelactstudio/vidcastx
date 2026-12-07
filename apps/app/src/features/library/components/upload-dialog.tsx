import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Progress } from "@vidcastx/ui/components/progress";

import { useAppForm } from "#app/components/form/use-app-form";
import { FolderPicker } from "#app/features/library/components/folder-picker";
import { UploadFormSchema } from "#app/features/library/validator/library-schema";
import { useActiveOrg } from "#app/features/organizations";
import {
  ACCEPT_ATTRIBUTE,
  cancelUpload,
  isUploadActive,
  startUpload,
  titleFromFilename,
  UploadStatusLine,
  useUpload,
} from "#app/features/uploads";
import { queryKeys } from "#app/lib/query-keys";

interface UploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The folder the library is showing; the upload goes there unless changed. */
  folderId: string | null;
}

export function UploadDialog({ open, onOpenChange, folderId }: UploadDialogProps) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  const [uploadId, setUploadId] = useState<string | null>(null);
  const upload = useUpload(uploadId);
  const fileInput = useRef<HTMLInputElement>(null);

  const form = useAppForm({
    defaultValues: { file: null as File | null, title: "", folderId, visibility: "private" as "private" | "public" },
    validators: { onSubmit: UploadFormSchema },
    onSubmit: ({ value }) => {
      if (!value.file) return;
      const id = startUpload({
        file: value.file,
        title: value.title,
        folderId: value.folderId,
        visibility: value.visibility,
        onSettled: () => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.library(orgId) });
        },
      });
      setUploadId(id);
    },
  });

  useEffect(() => {
    if (open) return;
    // Closing never stops an upload; it only returns the dialog to an empty form.
    setUploadId(null);
    form.reset({ file: null, title: "", folderId, visibility: "private" });
  }, [open, folderId, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload a video</DialogTitle>
          <DialogDescription>
            Large files are sent in parts, so an interrupted connection costs little. You can keep browsing while it
            uploads.
          </DialogDescription>
        </DialogHeader>

        {upload ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <p className="truncate text-xs font-medium">{upload.title}</p>
              <UploadStatusLine upload={upload} />
            </div>
            {isUploadActive(upload) ? <Progress value={upload.progress} /> : null}
            <DialogFooter>
              {isUploadActive(upload) ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    cancelUpload(upload.id);
                  }}
                >
                  Cancel upload
                </Button>
              ) : null}
              {upload.status === "complete" && upload.videoId ? (
                <Button
                  render={<Link to="/videos/$videoId" params={{ videoId: upload.videoId }} />}
                  onClick={() => {
                    onOpenChange(false);
                  }}
                >
                  Open video
                </Button>
              ) : null}
              <Button
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                }}
              >
                {isUploadActive(upload) ? "Hide" : "Close"}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.Field name="file">
              {(field) => {
                const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={invalid}>
                    <FieldLabel htmlFor="upload-file">Video file</FieldLabel>
                    <Input
                      id="upload-file"
                      ref={fileInput}
                      type="file"
                      accept={ACCEPT_ATTRIBUTE}
                      aria-invalid={invalid}
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        field.handleChange(file);
                        if (file && form.getFieldValue("title").trim() === "") {
                          form.setFieldValue("title", titleFromFilename(file.name));
                        }
                      }}
                    />
                    {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                  </Field>
                );
              }}
            </form.Field>

            <form.AppField name="title">
              {(field) => <field.TextField label="Title" description="Defaults to the file name." />}
            </form.AppField>

            <form.Field name="folderId">
              {(field) => (
                <Field>
                  <FieldLabel>Folder</FieldLabel>
                  <FolderPicker value={field.state.value} onChange={field.handleChange} />
                  <FieldDescription>The video is added to the folder shown above.</FieldDescription>
                </Field>
              )}
            </form.Field>

            <form.Field name="visibility">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor="upload-visibility">Visibility</FieldLabel>
                  <NativeSelect
                    id="upload-visibility"
                    className="w-full"
                    value={field.state.value}
                    onChange={(event) => {
                      field.handleChange(event.target.value === "public" ? "public" : "private");
                    }}
                  >
                    <NativeSelectOption value="private">Private (signed playback)</NativeSelectOption>
                    <NativeSelectOption value="public">Public (anyone with the link)</NativeSelectOption>
                  </NativeSelect>
                </Field>
              )}
            </form.Field>

            <DialogFooter>
              <form.AppForm>
                <form.SubmitButton pendingLabel="Starting...">Upload</form.SubmitButton>
              </form.AppForm>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
