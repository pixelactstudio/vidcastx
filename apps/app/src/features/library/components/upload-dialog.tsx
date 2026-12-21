import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CloudUpload, ChevronDown, CircleCheck, FileVideo, Folder, Link2, MonitorUp, X } from "lucide-react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@vidcastx/ui/components/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Progress } from "@vidcastx/ui/components/progress";
import { FileDropzone } from "@vidcastx/ui/sdk/file-dropzone";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { UploadFormValues, UploadSource } from "#app/features/library/validator/library-schema";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { folderLevelQueryOptions } from "#app/features/library/api/library-queries";
import { FolderPicker } from "#app/features/library/components/folder-picker";
import { ROOT_LABEL } from "#app/features/library/utils/browse";
import { UploadFormSchema } from "#app/features/library/validator/library-schema";
import { useActiveOrg } from "#app/features/organizations";
import {
  ACCEPT_ATTRIBUTE,
  cancelUpload,
  isUploadActive,
  optionalVideoFields,
  startUpload,
  titleFromFilename,
  UploadStatusLine,
  useUpload,
  validateUploadFile,
} from "#app/features/uploads";
import { useImportVideo } from "#app/features/videos";
import { errorMessage } from "#app/lib/api-error";
import { formatBytes } from "#app/lib/format";
import { queryKeys } from "#app/lib/query-keys";

interface UploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The folder the library is showing; the upload goes there unless changed. */
  folderId: string | null;
  /** Which source the dialog opens on. */
  initialSource?: UploadSource;
  /** The visibility the form starts with (a folder can ask for its new videos to be public). */
  defaultVisibility?: "private" | "public";
}

const SOURCES = [
  {
    value: "file",
    label: (
      <>
        <MonitorUp />
        Files
      </>
    ),
  },
  {
    value: "url",
    label: (
      <>
        <Link2 />
        From a URL
      </>
    ),
  },
] as const;

function emptyForm(
  folderId: string | null,
  source: UploadSource,
  visibility: "private" | "public" = "private",
): UploadFormValues {
  return {
    source,
    files: [],
    url: "",
    title: "",
    folderId,
    visibility,
    description: "",
    externalId: "",
    passthrough: "",
  };
}

/** Files one batch takes; the uploads themselves run two at a time. */
const MAX_FILES = 20;

/** Where the videos go, on one line; Change opens the folder tree. */
function Destination({ folderId, onChange }: { folderId: string | null; onChange: (id: string | null) => void }) {
  const { id: orgId } = useActiveOrg();
  const [choosing, setChoosing] = useState(false);
  const level = useQuery(folderLevelQueryOptions(orgId, folderId));
  const path = [ROOT_LABEL, ...(level.data?.ancestors.map((folder) => folder.name) ?? [])].join(" / ");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-sm">
        <Folder aria-hidden className="text-quaternary size-4 shrink-0" />
        <span className="text-muted-foreground">Uploading to</span>
        <span className="min-w-0 flex-1 truncate font-medium">{path}</span>
        <Button
          type="button"
          variant="link"
          size="sm"
          className="px-0"
          aria-expanded={choosing}
          onClick={() => {
            setChoosing((open) => !open);
          }}
        >
          {choosing ? "Done" : "Change"}
        </Button>
      </div>
      {choosing ? <FolderPicker value={folderId} onChange={onChange} /> : null}
    </div>
  );
}

function submitLabel(source: UploadSource, count: number): string {
  if (source === "url") return "Import video";
  return count > 1 ? `Upload ${String(count)} videos` : "Upload";
}

function fileKey(file: File, index: number): string {
  return `${String(index)}:${file.name}:${String(file.size)}:${String(file.lastModified)}`;
}

function ChosenFiles({ files, onRemove }: { files: File[]; onRemove: (index: number) => void }) {
  return (
    <ul aria-label="Chosen files" className="flex max-h-48 flex-col gap-2 overflow-y-auto">
      {files.map((file, index) => (
        <li key={fileKey(file, index)} className="flex items-center gap-3 rounded-lg border p-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md border shadow-xs">
            <FileVideo className="text-secondary-foreground size-4" aria-hidden />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium" title={file.name}>
              {file.name}
            </span>
            <span className="text-muted-foreground text-xs tabular-nums">{formatBytes(file.size)}</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${file.name}`}
            onClick={() => {
              onRemove(index);
            }}
          >
            <X />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function DoneView({
  title,
  status,
  videoId,
  onClose,
  extra,
}: {
  title: string;
  status: ReactNode;
  videoId: string | null;
  onClose: () => void;
  extra?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="truncate text-sm font-medium">{title}</p>
        {status}
      </div>
      {extra}
      <DialogFooter>
        {videoId ? (
          <Link to="/videos/$videoId" params={{ videoId }} onClick={onClose} className={buttonVariants()}>
            Open video
          </Link>
        ) : null}
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </div>
  );
}

/** Uploads one or several files from this computer, or imports one video from a link the API fetches. */
export function UploadDialog({
  open,
  onOpenChange,
  folderId,
  initialSource = "file",
  defaultVisibility = "private",
}: UploadDialogProps) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  const importVideo = useImportVideo();
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [imported, setImported] = useState<{ id: string; title: string } | null>(null);
  const [rejected, setRejected] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const upload = useUpload(uploadId);

  function refreshLibrary() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.library(orgId) });
  }

  function uploadFiles(value: UploadFormValues) {
    const [only] = value.files;
    if (value.files.length === 1 && only) {
      setUploadId(
        startUpload({
          file: only,
          title: value.title,
          folderId: value.folderId,
          visibility: value.visibility,
          ...optionalVideoFields(value),
          onSettled: refreshLibrary,
        }),
      );
      return;
    }
    for (const file of value.files) {
      startUpload({
        file,
        title: titleFromFilename(file.name),
        folderId: value.folderId,
        visibility: value.visibility,
        onSettled: refreshLibrary,
      });
    }
    toast.success(`Uploading ${String(value.files.length)} videos`, {
      description: "Their progress shows in the corner; you can keep working.",
    });
    onOpenChange(false);
  }

  async function importFromUrl(value: UploadFormValues) {
    const title = value.title.trim();
    try {
      const video = await importVideo.mutateAsync({
        input: { url: value.url.trim() },
        visibility: value.visibility,
        ...(title ? { title } : {}),
        ...(value.folderId ? { folderId: value.folderId } : {}),
        ...optionalVideoFields(value),
      });
      setImported({ id: video.id, title: video.title });
    } catch (error) {
      // useImportVideo already logged and toasted; keep the reason next to the form too.
      setSubmitError(errorMessage(error, "Could not import the video"));
    }
  }

  const form = useAppForm({
    defaultValues: emptyForm(folderId, initialSource, defaultVisibility),
    validators: { onSubmit: UploadFormSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      if (value.source === "url") await importFromUrl(value);
      else uploadFiles(value);
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(emptyForm(folderId, initialSource, defaultVisibility));
      return;
    }
    // Closing never stops an upload; it only returns the dialog to an empty form.
    setUploadId(null);
    setImported(null);
    setRejected([]);
    setSubmitError(null);
  }, [open, folderId, initialSource, defaultVisibility, form]);

  const close = () => {
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogIconHeader icon={CloudUpload}>
          <DialogTitle>Upload videos</DialogTitle>
          <DialogDescription>
            MP4, MOV, MKV or WebM up to 50 GB. Uploads resume if the connection drops, and run while you keep working.
          </DialogDescription>
        </DialogIconHeader>

        {upload ? (
          <DoneView
            title={upload.title}
            status={<UploadStatusLine upload={upload} />}
            videoId={upload.status === "complete" ? upload.videoId : null}
            onClose={close}
            extra={
              isUploadActive(upload) ? (
                <div className="flex items-center gap-3">
                  <Progress value={upload.progress} className="flex-1" />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      cancelUpload(upload.id);
                    }}
                  >
                    Cancel upload
                  </Button>
                </div>
              ) : null
            }
          />
        ) : null}

        {imported ? (
          <DoneView
            title={imported.title}
            videoId={imported.id}
            onClose={close}
            status={
              <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
                <CircleCheck className="size-3.5 text-success" aria-hidden />
                Import started. Processing begins as soon as the server has the file.
              </p>
            }
          />
        ) : null}

        {upload || imported ? null : (
          <form
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.Field name="source">
              {(field) => (
                <SegmentedControl
                  aria-label="Source"
                  className="w-full *:flex-1"
                  value={field.state.value}
                  onValueChange={(source) => {
                    field.handleChange(source);
                    setSubmitError(null);
                  }}
                  options={SOURCES}
                />
              )}
            </form.Field>

            <form.Subscribe selector={(state) => state.values.source}>
              {(source) =>
                source === "file" ? (
                  <form.Field name="files">
                    {(field) => {
                      const files = field.state.value;
                      const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
                      return (
                        <Field data-invalid={invalid}>
                          <FileDropzone
                            multiple
                            accept={ACCEPT_ATTRIBUTE}
                            title={files.length > 0 ? "Add more videos" : "Drag and drop video files"}
                            description={`Up to ${String(MAX_FILES)} files at a time · resumable`}
                            buttonLabel="Choose files"
                            className={files.length > 0 ? "py-4" : undefined}
                            onFiles={(added) => {
                              const all = [...files, ...added];
                              const next = all.slice(0, MAX_FILES);
                              field.handleChange(next);
                              setRejected(
                                all.length > MAX_FILES
                                  ? [`Only the first ${String(MAX_FILES)} files were kept. Upload the others next.`]
                                  : [],
                              );
                              const [only] = next;
                              if (next.length === 1 && only && form.getFieldValue("title").trim() === "") {
                                form.setFieldValue("title", titleFromFilename(only.name));
                              }
                            }}
                            onReject={(rejections) => {
                              setRejected(
                                rejections.map(
                                  ({ file }) =>
                                    `${file.name}: ${validateUploadFile(file) ?? "This file cannot be uploaded."}`,
                                ),
                              );
                            }}
                          />
                          {files.length > 0 ? (
                            <ChosenFiles
                              files={files}
                              onRemove={(index) => {
                                field.handleChange(files.filter((_file, position) => position !== index));
                              }}
                            />
                          ) : null}
                          {rejected.map((message) => (
                            <p key={message} role="alert" className="text-destructive text-sm">
                              {message}
                            </p>
                          ))}
                          {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                        </Field>
                      );
                    }}
                  </form.Field>
                ) : (
                  <form.Field name="url">
                    {(field) => {
                      const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
                      return (
                        <Field data-invalid={invalid}>
                          <FieldLabel htmlFor="upload-url">Video URL</FieldLabel>
                          <Input
                            id="upload-url"
                            type="url"
                            inputMode="url"
                            placeholder="https://example.com/keynote.mp4"
                            aria-invalid={invalid}
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(event) => {
                              field.handleChange(event.target.value);
                            }}
                          />
                          <FieldDescription>
                            A public http(s) link to the file itself, not to a page that plays it.
                          </FieldDescription>
                          {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                        </Field>
                      );
                    }}
                  </form.Field>
                )
              }
            </form.Subscribe>

            <form.Subscribe selector={(state) => state.values.source === "url" || state.values.files.length === 1}>
              {(single) =>
                single ? (
                  <>
                    <form.AppField name="title">
                      {(field) => <field.TextField label="Title" description="Defaults to the file name." />}
                    </form.AppField>
                    <Collapsible>
                      <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group/more flex items-center gap-1 text-sm font-medium">
                        <ChevronDown className="size-3.5 transition-transform group-data-panel-open/more:rotate-180" />
                        More options
                      </CollapsibleTrigger>
                      <CollapsibleContent className="flex flex-col gap-4 pt-4">
                        <form.AppField name="description">
                          {(field) => (
                            <field.TextField label="Description" multiline placeholder="What is this video about?" />
                          )}
                        </form.AppField>
                        <form.AppField name="externalId">
                          {(field) => (
                            <field.TextField
                              label="External ID"
                              placeholder="rec_4821"
                              description="Your own ID for this video, such as a record in your app."
                            />
                          )}
                        </form.AppField>
                        <form.AppField name="passthrough">
                          {(field) => (
                            <field.TextField
                              label="Passthrough"
                              multiline
                              placeholder='{"customer":"acme"}'
                              description="Up to 1,000 characters of your own data, returned untouched in the API and webhooks."
                            />
                          )}
                        </form.AppField>
                      </CollapsibleContent>
                    </Collapsible>
                  </>
                ) : null
              }
            </form.Subscribe>

            <form.Field name="folderId">
              {(field) => <Destination folderId={field.state.value} onChange={field.handleChange} />}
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

            <FormError message={submitError} />
            <DialogFooter>
              <DialogCancel />
              <form.AppForm>
                <form.Subscribe selector={(state) => submitLabel(state.values.source, state.values.files.length)}>
                  {(label) => <form.SubmitButton pendingLabel="Starting...">{label}</form.SubmitButton>}
                </form.Subscribe>
              </form.AppForm>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
