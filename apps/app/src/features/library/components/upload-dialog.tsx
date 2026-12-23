import type { Dispatch, ReactNode, SetStateAction } from "react";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertCircle, ChevronDown, Film01, Plus, XClose } from "@untitledui/icons";
import { toast } from "sonner";

import { videoFileExtension } from "@vidcastx/media-formats";
import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@vidcastx/ui/components/collapsible";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Progress } from "@vidcastx/ui/components/progress";
import { cn } from "@vidcastx/ui/lib/utils";
import { FileDropzone } from "@vidcastx/ui/sdk/file-dropzone";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { UploadFormValues, UploadSource } from "#app/features/library/validator/library-schema";
import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { MarkedInput } from "#app/components/invalid-mark";
import { Notice } from "#app/components/notice";
import { folderLevelQueryOptions } from "#app/features/library/api/library-queries";
import { FolderPicker } from "#app/features/library/components/folder-picker";
import { countLabel, ROOT_LABEL } from "#app/features/library/utils/browse";
import { UploadFormSchema } from "#app/features/library/validator/library-schema";
import { useActiveOrg } from "#app/features/organizations";
import {
  ACCEPT_ATTRIBUTE,
  cancelUpload,
  isUploadActive,
  optionalVideoFields,
  retryUpload,
  startUpload,
  titleFromFilename,
  useUpload,
  validateUploadFile,
} from "#app/features/uploads";
import { useImportVideo, useInvalidateVideos } from "#app/features/videos";
import { errorMessage } from "#app/lib/api-error";
import { formatBytes } from "#app/lib/format";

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

/** Words that differ on a phone. */
function ByWidth({ phone, wide }: { phone: string; wide: string }) {
  return (
    <>
      <span className="max-md:hidden">{wide}</span>
      <span className="md:hidden">{phone}</span>
    </>
  );
}

const SOURCES = [
  { value: "file", label: <ByWidth wide="From this computer" phone="From this phone" /> },
  { value: "url", label: "From a URL" },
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

interface Refused {
  key: string;
  name: string;
  size: number;
  reason: string;
}

function fileKey(file: File, index: number): string {
  return `${String(index)}:${file.name}:${String(file.size)}:${String(file.lastModified)}`;
}

/** The folder the videos go to: a select-like button that opens the folder tree under itself. */
function Destination({
  folderId,
  open,
  onOpenChange,
  onChange,
}: {
  folderId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (id: string | null) => void;
}) {
  const { id: orgId } = useActiveOrg();
  const level = useQuery(folderLevelQueryOptions(orgId, folderId));
  const name = folderId === null ? ROOT_LABEL : (level.data?.ancestors.at(-1)?.name ?? "…");
  return (
    <Field>
      <FieldLabel htmlFor="upload-folder">Folder</FieldLabel>
      <Button
        id="upload-folder"
        type="button"
        variant="outline"
        className="w-full justify-start font-normal pointer-coarse:h-11"
        aria-expanded={open}
        onClick={() => {
          onOpenChange(!open);
        }}
      >
        <span className="min-w-0 flex-1 truncate text-left">{name}</span>
        <ChevronDown />
      </Button>
      {open ? <FolderPicker value={folderId} onChange={onChange} /> : null}
    </Field>
  );
}

function submitLabel(source: UploadSource, count: number): string {
  if (source === "url") return "Import video";
  return count > 1 ? `Upload ${String(count)} videos` : "Upload";
}

function ChosenFiles({ files, onRemove }: { files: File[]; onRemove: (index: number) => void }) {
  return (
    <ul aria-label="Chosen files" className="flex flex-col gap-2">
      {files.map((file, index) => (
        <li key={fileKey(file, index)} className="border-border flex items-center gap-3 rounded-md border p-3">
          <Film01 className="text-icon size-5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-medium" title={file.name}>
            {file.name}
          </span>
          <span className="text-muted-foreground shrink-0 tabular-nums">{formatBytes(file.size)}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${file.name}`}
            onClick={() => {
              onRemove(index);
            }}
          >
            <XClose />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function RefusedFiles({ refused, onDismiss }: { refused: Refused[]; onDismiss: (key: string) => void }) {
  if (refused.length === 0) return null;
  return (
    <div role="alert" className="mt-2 flex flex-col gap-2">
      <p className="font-medium">
        {countLabel(refused.length, "file")} {refused.length === 1 ? "was" : "were"} not added
      </p>
      <ul className="border-border divide-border divide-y rounded-md border">
        {refused.map((file) => (
          <li key={file.key} className="flex items-center gap-3 p-3">
            <AlertCircle className="text-destructive size-5 shrink-0" aria-hidden />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium" title={file.name}>
                {file.name}
              </span>
              <span className="text-destructive">{file.reason}</span>
            </span>
            {/* The size of a file that is no video says nothing about why it is refused. */}
            {videoFileExtension(file.name) ? (
              <span className="text-muted-foreground shrink-0 tabular-nums">{formatBytes(file.size)}</span>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Dismiss ${file.name}`}
              onClick={() => {
                onDismiss(file.key);
              }}
            >
              <XClose />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The chosen files and the refused ones, with a zone to drop or choose more into. */
function FilesField({
  files,
  onChange,
  refused,
  onRefusedChange,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  refused: Refused[];
  onRefusedChange: Dispatch<SetStateAction<Refused[]>>;
}) {
  const more = useRef<HTMLInputElement>(null);

  function add(added: File[]) {
    const good: File[] = [];
    const bad: Refused[] = [];
    for (const [index, file] of added.entries()) {
      const reason =
        validateUploadFile(file) ??
        (files.length + good.length >= MAX_FILES ? `Upload at most ${String(MAX_FILES)} files at a time.` : null);
      if (reason) bad.push({ key: fileKey(file, index), name: file.name, size: file.size, reason });
      else good.push(file);
    }
    // The drop zone reports what it took and what its filter refused one after the other, so the two add up.
    onRefusedChange((listed) => [...listed.filter((old) => !bad.some((file) => file.key === old.key)), ...bad]);
    if (good.length > 0) onChange([...files, ...good]);
  }

  return (
    <div
      className="flex flex-col gap-2"
      onDragOver={(event) => {
        event.preventDefault();
      }}
      onDrop={(event) => {
        // The first choice has its own zone; this takes the files dropped onto the list.
        if (files.length === 0) return;
        event.preventDefault();
        event.stopPropagation();
        add([...event.dataTransfer.files]);
      }}
    >
      {files.length === 0 ? (
        <FileDropzone
          multiple
          accept={ACCEPT_ATTRIBUTE}
          title="or drop videos here"
          description="MP4, MOV, WebM, MKV and more, up to 50 GB each."
          buttonLabel="Choose files"
          onFiles={add}
          onReject={(rejections) => {
            add(rejections.map(({ file }) => file));
          }}
        />
      ) : (
        <>
          <ChosenFiles
            files={files}
            onRemove={(index) => {
              onChange(files.filter((_file, position) => position !== index));
            }}
          />
          <Button
            type="button"
            variant="link"
            className="text-secondary-foreground self-start"
            onClick={() => {
              more.current?.click();
            }}
          >
            <Plus />
            Add more videos
          </Button>
          <input
            ref={more}
            type="file"
            multiple
            accept={ACCEPT_ATTRIBUTE}
            className="hidden"
            aria-label="Add more videos"
            onChange={(event) => {
              add([...(event.target.files ?? [])]);
              event.target.value = "";
            }}
          />
        </>
      )}
      <RefusedFiles
        refused={refused}
        onDismiss={(key) => {
          onRefusedChange((listed) => listed.filter((file) => file.key !== key));
        }}
      />
    </div>
  );
}

/** What the dialog says once it has handed the work over: a heading, a sentence and the ways on. */
function Outcome({
  title,
  description,
  children,
  actions,
}: {
  title: string;
  description: string;
  children?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {children}
      <DialogFooter>{actions}</DialogFooter>
    </>
  );
}

function CloseButton({ onClose, primary = false }: { onClose: () => void; primary?: boolean }) {
  return (
    <Button variant={primary ? "default" : "outline"} onClick={onClose}>
      Close
    </Button>
  );
}

function OpenVideoLink({ videoId, onClose }: { videoId: string; onClose: () => void }) {
  return (
    <Link to="/videos/$videoId" params={{ videoId }} onClick={onClose} className={buttonVariants()}>
      Open video
    </Link>
  );
}

/** The one upload the dialog stays open for, from its progress to how it ended. */
function UploadOutcome({ uploadId, onClose }: { uploadId: string; onClose: () => void }) {
  const upload = useUpload(uploadId);
  if (!upload) return null;

  if (isUploadActive(upload)) {
    return (
      <Outcome
        title="Uploading"
        description="You can close this window. The upload goes on, and you find it at the bottom right."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => {
                cancelUpload(upload.id);
              }}
            >
              Cancel upload
            </Button>
            <CloseButton onClose={onClose} primary />
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate font-medium">{upload.title}</p>
            <span className="text-muted-foreground tabular-nums">{upload.progress}%</span>
          </div>
          <Progress value={upload.progress} aria-label={`Upload progress of ${upload.title}`} />
        </div>
      </Outcome>
    );
  }

  if (upload.status === "error") {
    return (
      <Outcome
        title="The upload failed"
        description={upload.error ?? "Check your connection and try again."}
        actions={
          <>
            <CloseButton onClose={onClose} />
            <Button
              onClick={() => {
                retryUpload(upload.id);
              }}
            >
              Try again
            </Button>
          </>
        }
      />
    );
  }

  if (upload.status === "cancelled") {
    return (
      <Outcome title="Upload cancelled" description="Nothing was kept." actions={<CloseButton onClose={onClose} />} />
    );
  }

  return (
    <Outcome
      title={`${upload.title} is uploaded`}
      description="Processing has started. It can be played as soon as that is done."
      actions={
        <>
          <CloseButton onClose={onClose} />
          {upload.videoId ? <OpenVideoLink videoId={upload.videoId} onClose={onClose} /> : null}
        </>
      }
    />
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
  const invalidateVideos = useInvalidateVideos();
  const importVideo = useImportVideo();
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [imported, setImported] = useState<{ id: string; title: string } | null>(null);
  const [refused, setRefused] = useState<Refused[]>([]);
  const [choosingFolder, setChoosingFolder] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  function refreshVideos() {
    void invalidateVideos();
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
          onSettled: refreshVideos,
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
        onSettled: refreshVideos,
      });
    }
    toast.success(`Uploading ${String(value.files.length)} videos`, {
      description: "Their progress shows in the corner. You can keep working.",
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
      console.error("import from a URL failed", error);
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
    setRefused([]);
    setChoosingFolder(false);
    setSubmitError(null);
  }, [open, folderId, initialSource, defaultVisibility, form]);

  const close = () => {
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {uploadId ? <UploadOutcome uploadId={uploadId} onClose={close} /> : null}

        {imported ? (
          <Outcome
            title="Import started"
            description={`“${imported.title}” is being fetched. Processing begins as soon as the server has the file.`}
            actions={
              <>
                <CloseButton onClose={close} />
                <OpenVideoLink videoId={imported.id} onClose={close} />
              </>
            }
          />
        ) : null}

        {uploadId || imported ? null : (
          <>
            <DialogHeader>
              <DialogTitle>Upload a video</DialogTitle>
              <DialogDescription>
                <form.Subscribe
                  selector={(state) => ({ source: state.values.source, count: state.values.files.length })}
                >
                  {({ source, count }) => {
                    if (source === "url") return "The server fetches the file. You can keep working meanwhile.";
                    if (count > 1) return "Each file becomes a video, named after the file.";
                    return (
                      <ByWidth
                        wide="You can keep working while it uploads."
                        phone="Keep this page open until it is done."
                      />
                    );
                  }}
                </form.Subscribe>
              </DialogDescription>
            </DialogHeader>
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
              }}
            >
              <DialogBody className="gap-4">
                {submitError ? (
                  <Notice kind="error" title="The video could not be imported">
                    {submitError}
                  </Notice>
                ) : null}
                <form.Field name="source">
                  {(field) => (
                    <SegmentedControl
                      aria-label="Source"
                      className="self-start"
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
                          const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
                          return (
                            <Field data-invalid={invalid}>
                              <FilesField
                                files={field.state.value}
                                refused={refused}
                                onRefusedChange={setRefused}
                                onChange={(files) => {
                                  field.handleChange(files);
                                  const [only] = files;
                                  if (files.length === 1 && only && form.getFieldValue("title").trim() === "") {
                                    form.setFieldValue("title", titleFromFilename(only.name));
                                  }
                                }}
                              />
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
                              <MarkedInput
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
                                A public link to the file itself, not to a page that plays it.
                              </FieldDescription>
                              {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                            </Field>
                          );
                        }}
                      </form.Field>
                    )
                  }
                </form.Subscribe>

                <form.Subscribe
                  selector={(state) => ({ source: state.values.source, count: state.values.files.length })}
                >
                  {({ source, count }) =>
                    source === "url" || count === 1 ? (
                      <>
                        <form.AppField name="title">
                          {(field) => (
                            <field.TextField
                              label="Title"
                              placeholder={source === "url" ? "The file name, if you leave this empty" : undefined}
                            />
                          )}
                        </form.AppField>
                        <Collapsible>
                          <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group/more focus-visible:ring-ring flex items-center gap-1 rounded-xs font-medium outline-none focus-visible:ring-2 pointer-coarse:min-h-11">
                            <ChevronDown className="size-4 transition-transform group-data-panel-open/more:rotate-180" />
                            More options
                          </CollapsibleTrigger>
                          <CollapsibleContent className="flex flex-col gap-4 pt-4">
                            <form.AppField name="description">
                              {(field) => (
                                <field.TextField
                                  label="Description, optional"
                                  multiline
                                  placeholder="What is this video about?"
                                />
                              )}
                            </form.AppField>
                            <form.AppField name="externalId">
                              {(field) => (
                                <field.TextField
                                  label="External ID, optional"
                                  placeholder="rec_4821"
                                  description="Your own ID for this video, such as a record in your app."
                                />
                              )}
                            </form.AppField>
                            <form.AppField name="passthrough">
                              {(field) => (
                                <field.TextField
                                  label="Passthrough, optional"
                                  multiline
                                  placeholder='{"customer":"acme"}'
                                  description="Up to 1,000 characters of your own data. It comes back untouched in the API and webhooks."
                                />
                              )}
                            </form.AppField>
                          </CollapsibleContent>
                        </Collapsible>
                      </>
                    ) : null
                  }
                </form.Subscribe>

                <div className={cn("grid items-start gap-4", !choosingFolder && "md:grid-cols-2")}>
                  <form.Field name="folderId">
                    {(field) => (
                      <Destination
                        folderId={field.state.value}
                        open={choosingFolder}
                        onOpenChange={setChoosingFolder}
                        onChange={field.handleChange}
                      />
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
                          <NativeSelectOption value="private">Private</NativeSelectOption>
                          <NativeSelectOption value="public">Public</NativeSelectOption>
                        </NativeSelect>
                      </Field>
                    )}
                  </form.Field>
                </div>
              </DialogBody>
              <DialogFooter>
                <DialogCancel />
                <form.AppForm>
                  <form.Subscribe selector={(state) => submitLabel(state.values.source, state.values.files.length)}>
                    {(label) => <form.SubmitButton pendingLabel="Starting...">{label}</form.SubmitButton>}
                  </form.Subscribe>
                </form.AppForm>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
