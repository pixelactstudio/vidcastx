import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Captions, Download, FileText, MoreHorizontal, Pencil, Trash2, X } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { FileDropzone } from "@vidcastx/ui/sdk/file-dropzone";

import type { CaptionTrack } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { ErrorState } from "#app/components/error-state";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import {
  useDeleteCaptions,
  useDownloadCaptions,
  useTranslateCaptions,
  useUpdateCaptionSettings,
  useUploadCaptions,
} from "#app/features/videos/api/video-mutations";
import { captionsQueryOptions } from "#app/features/videos/api/video-queries";
import {
  CaptionTranslateSchema,
  CaptionUploadSchema,
  captionUploadBody,
  MAX_CAPTIONS_BYTES,
  parseLanguageList,
} from "#app/features/videos/validator/caption-schema";
import { errorMessage } from "#app/lib/api-error";
import { formatBytes } from "#app/lib/format";

const SOURCE_LABELS = {
  generated: "AI",
  translated: "Translated",
  uploaded: "Uploaded",
} as const;

interface CaptionsCardProps {
  orgId: string;
  videoId: string;
  /** Uploading, translating and deleting need an owner or admin. */
  canManage: boolean;
  /** Translations are running: refresh the list until they are done. */
  translating?: boolean;
  /** Opens the caption editor on a track (owners and admins). */
  onEdit?: (language: string) => void;
}

/** Default, closed captions (SDH) and forced: how players treat the track (CFGO-05). */
function TrackSettingsMenu({ track, videoId }: { track: CaptionTrack; videoId: string }) {
  const update = useUpdateCaptionSettings(videoId);
  const change = (patch: Parameters<typeof update.mutate>[0]["patch"]) => {
    update.mutate({ language: track.language, patch });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Settings of the ${track.label} captions`}
            disabled={update.isPending}
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuCheckboxItem
          checked={track.default}
          onCheckedChange={(checked) => {
            change({ default: checked });
          }}
        >
          Show by default
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={track.kind === "captions"}
          onCheckedChange={(checked) => {
            change({ kind: checked ? "captions" : "subtitles" });
          }}
        >
          Closed captions (SDH)
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={track.forced}
          onCheckedChange={(checked) => {
            change({ forced: checked });
          }}
        >
          Forced (foreign lines only)
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={track.reviewed}
          onCheckedChange={(checked) => {
            change({ reviewed: checked });
          }}
        >
          Reviewed by a person
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface TrackRowProps {
  track: CaptionTrack;
  videoId: string;
  canManage: boolean;
  onEdit?: ((language: string) => void) | undefined;
}

function TrackRow({ track, videoId, canManage, onEdit }: TrackRowProps) {
  const [confirming, setConfirming] = useState(false);
  const remove = useDeleteCaptions(videoId);
  const download = useDownloadCaptions(videoId);

  return (
    <li className="flex items-center justify-between gap-2 text-xs">
      <a className="truncate hover:underline" href={track.url} target="_blank" rel="noreferrer">
        {track.label} <span className="text-muted-foreground">({track.language})</span>
      </a>
      <span className="flex items-center gap-1">
        {track.default ? <Badge>Default</Badge> : null}
        {track.kind === "captions" ? <Badge variant="outline">SDH</Badge> : null}
        {track.forced ? <Badge variant="outline">Forced</Badge> : null}
        <Badge variant="outline">{SOURCE_LABELS[track.source]}</Badge>
        {track.reviewed ? <Badge variant="secondary">Reviewed</Badge> : null}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label={`Download ${track.label} captions`} />}
          >
            <Download />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => {
                download.mutate({ language: track.language, format: "vtt" });
              }}
            >
              WebVTT (.vtt)
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                download.mutate({ language: track.language, format: "srt" });
              }}
            >
              SubRip (.srt)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {canManage && onEdit ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Edit ${track.label} captions`}
            onClick={() => {
              onEdit(track.language);
            }}
          >
            <Pencil />
          </Button>
        ) : null}
        {canManage ? <TrackSettingsMenu track={track} videoId={videoId} /> : null}
        {canManage ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Delete ${track.label} captions`}
            onClick={() => {
              setConfirming(true);
            }}
          >
            <Trash2 />
          </Button>
        ) : null}
      </span>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete this caption track?"
        description={`The ${track.label} captions stop showing in the player. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(track.language, {
            onSuccess: () => {
              setConfirming(false);
            },
          });
        }}
      />
    </li>
  );
}

function ChosenCaptionFile({ file, onRemove }: { file: File; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-3 border px-3 py-2">
      <FileText className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-xs font-medium" title={file.name}>
        {file.name}
      </span>
      <span className="text-muted-foreground text-[11px] tabular-nums">{formatBytes(file.size)}</span>
      <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${file.name}`} onClick={onRemove}>
        <X />
      </Button>
    </div>
  );
}

/** Upload a WebVTT file for a language; it replaces the track in that language. */
function UploadCaptionsForm({ videoId }: { videoId: string }) {
  const upload = useUploadCaptions(videoId);
  const [file, setFile] = useState<File | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { language: "", label: "" },
    validators: { onSubmit: CaptionUploadSchema },
    onSubmit: async ({ value, formApi }) => {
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
        formApi.reset();
        setFile(null);
      } catch (error) {
        // useUploadCaptions already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not upload the captions"));
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="language">
        {(field) => <field.TextField label="Language" placeholder="en" description="A code such as en, es or pt-BR." />}
      </form.AppField>
      <form.AppField name="label">
        {(field) => <field.TextField label="Label (optional)" placeholder="English" />}
      </form.AppField>
      {file ? (
        <ChosenCaptionFile
          file={file}
          onRemove={() => {
            setFile(null);
          }}
        />
      ) : (
        <FileDropzone
          accept=".vtt,.srt,text/vtt,application/x-subrip"
          title="WebVTT or SRT file"
          description="At most 1 MB. Replaces the track in that language."
          buttonLabel="Choose file"
          className="py-5"
          onFiles={([chosen]) => {
            setFile(chosen ?? null);
            setSubmitError(null);
          }}
          onReject={() => {
            setSubmitError("Choose a WebVTT (.vtt) or SubRip (.srt) file");
          }}
        />
      )}
      <FormError message={submitError} />
      <form.AppForm>
        <form.SubmitButton className="self-start" pendingLabel="Uploading...">
          Upload captions
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

/** Ask the AI to translate the captions into one or more languages. */
function TranslateCaptionsForm({ videoId }: { videoId: string }) {
  const translate = useTranslateCaptions(videoId);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { languages: "" },
    validators: { onSubmit: CaptionTranslateSchema },
    onSubmit: async ({ value, formApi }) => {
      setSubmitError(null);
      try {
        await translate.mutateAsync(parseLanguageList(value.languages));
        formApi.reset();
      } catch (error) {
        // useTranslateCaptions already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not start the translation"));
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="languages">
        {(field) => (
          <field.TextField
            label="Translate into"
            placeholder="es, fr"
            description="Language codes, separated by commas. Every cue keeps its timing; uploaded tracks are never replaced."
          />
        )}
      </form.AppField>
      <FormError message={submitError} />
      <form.AppForm>
        <form.SubmitButton className="self-start" pendingLabel="Queuing...">
          Translate captions
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

/** The video's caption tracks, one per language, and the translate and upload forms. */
export function CaptionsCard({ orgId, videoId, canManage, translating = false, onEdit }: CaptionsCardProps) {
  const captions = useQuery(captionsQueryOptions(orgId, videoId, translating));
  const hasTracks = (captions.data?.captions.length ?? 0) > 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Captions className="size-4" />
          Captions
        </CardTitle>
        <CardDescription>One track per language, shown in the player&apos;s captions menu.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {captions.isPending ? <Skeleton className="h-10 w-full" /> : null}
        {captions.isError ? (
          <ErrorState
            title="Could not load the captions"
            error={captions.error}
            onRetry={() => {
              void captions.refetch();
            }}
          />
        ) : null}
        {captions.data ? (
          captions.data.captions.length > 0 ? (
            <ul className="flex flex-col gap-1.5">
              {captions.data.captions.map((track) => (
                <TrackRow
                  key={track.language}
                  track={track}
                  videoId={videoId}
                  canManage={canManage}
                  onEdit={onEdit}
                />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-xs">No caption tracks yet.</p>
          )
        ) : null}
        {translating ? <p className="text-muted-foreground text-xs">Translating…</p> : null}
        {canManage && hasTracks ? <TranslateCaptionsForm videoId={videoId} /> : null}
        {canManage ? (
          <UploadCaptionsForm videoId={videoId} />
        ) : (
          <p className="text-muted-foreground text-[11px]">
            Only owners and admins can upload, translate or delete captions.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
