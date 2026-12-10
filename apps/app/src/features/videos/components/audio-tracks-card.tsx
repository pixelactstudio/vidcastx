import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileAudio, X } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { FileDropzone } from "@vidcastx/ui/sdk/file-dropzone";

import type { UploadedAudioRole } from "#app/features/videos/api/video-mutations";
import type { AudioTrack } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { ErrorState } from "#app/components/error-state";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useActiveOrg } from "#app/features/organizations";
import {
  useAddAudioTrack,
  useDeleteAudioTrack,
  useUpdateAudioTrack,
} from "#app/features/videos/api/video-mutations";
import { audioTracksQueryOptions } from "#app/features/videos/api/video-queries";
import { AUDIO_TRACK_ROLES, AudioTrackUploadSchema } from "#app/features/videos/validator/media-schema";
import { errorMessage } from "#app/lib/api-error";
import { formatBytes } from "#app/lib/format";

const ROLE_LABELS: Record<AudioTrack["role"], string> = {
  main: "Main",
  alternate: "Alternate",
  description: "Audio description",
  dub: "Dub",
  commentary: "Commentary",
};

const STATUS_LABELS: Record<AudioTrack["status"], string> = {
  waiting: "Waiting for its file",
  preparing: "Preparing",
  ready: "Ready",
  failed: "Failed",
};

const DEFAULT_ROLE: UploadedAudioRole = "alternate";

function isUploadedRole(value: string): value is UploadedAudioRole {
  return AUDIO_TRACK_ROLES.some((role) => role.value === value);
}

function AudioTrackRow({
  track,
  canManage,
  onMakeDefault,
  onDelete,
}: {
  track: AudioTrack;
  canManage: boolean;
  onMakeDefault: (track: AudioTrack) => void;
  onDelete: (track: AudioTrack) => void;
}) {
  const details = [ROLE_LABELS[track.role], track.language, track.source === "source" ? "In the file" : "Uploaded"];
  return (
    <li className="flex items-center justify-between gap-2 py-2">
      <div className="flex min-w-0 flex-col">
        <span className="flex items-center gap-2 text-sm">
          <span className="truncate">{track.name}</span>
          {track.isDefault ? <Badge variant="secondary">Default</Badge> : null}
          {track.status === "ready" ? null : (
            <Badge variant={track.status === "failed" ? "destructive" : "outline"}>{STATUS_LABELS[track.status]}</Badge>
          )}
        </span>
        <span className="text-muted-foreground text-xs">{details.filter(Boolean).join(" · ")}</span>
      </div>
      {canManage ? (
        <div className="flex shrink-0 gap-1">
          {track.isDefault || track.status !== "ready" ? null : (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Make ${track.name} the default`}
              onClick={() => {
                onMakeDefault(track);
              }}
            >
              Make default
            </Button>
          )}
          {track.source === "upload" ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Delete ${track.name}`}
              onClick={() => {
                onDelete(track);
              }}
            >
              Delete
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function ChosenAudioFile({ file, onRemove }: { file: File; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-3 border px-3 py-2">
      <FileAudio className="text-muted-foreground size-4 shrink-0" aria-hidden />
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

/** Upload an audio file as another track: a language, a dub, commentary or an audio description. */
function AddAudioTrackForm({ videoId }: { videoId: string }) {
  const add = useAddAudioTrack(videoId);
  const [file, setFile] = useState<File | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { trackName: "", trackLanguage: "", trackRole: DEFAULT_ROLE },
    validators: { onSubmit: AudioTrackUploadSchema },
    onSubmit: async ({ value, formApi }) => {
      setSubmitError(null);
      if (!file) {
        setSubmitError("Choose an audio file");
        return;
      }
      try {
        await add.mutateAsync({
          file,
          name: value.trackName.trim(),
          language: value.trackLanguage.trim(),
          role: value.trackRole,
        });
        formApi.reset();
        setFile(null);
      } catch (error) {
        // useAddAudioTrack already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not add the audio track"));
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
      <form.AppField name="trackName">
        {(field) => <field.TextField label="Name (optional)" placeholder="Español" />}
      </form.AppField>
      <form.AppField name="trackLanguage">
        {(field) => (
          <field.TextField label="Language (optional)" placeholder="es" description="A code such as es or pt-BR." />
        )}
      </form.AppField>
      <form.Field name="trackRole">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="audio-track-role">Kind</FieldLabel>
            <NativeSelect
              id="audio-track-role"
              className="w-full"
              value={field.state.value}
              onChange={(event) => {
                const value = event.target.value;
                if (isUploadedRole(value)) field.handleChange(value);
              }}
            >
              {AUDIO_TRACK_ROLES.map((role) => (
                <NativeSelectOption key={role.value} value={role.value}>
                  {role.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}
      </form.Field>
      {file ? (
        <ChosenAudioFile
          file={file}
          onRemove={() => {
            setFile(null);
          }}
        />
      ) : (
        <FileDropzone
          accept="audio/*,.m4a,.mp3,.wav,.aac,.flac,.ogg,.opus"
          title="Audio file"
          description="MP3, M4A, WAV, FLAC and similar. It plays in sync with the video, from its start."
          buttonLabel="Choose file"
          className="py-5"
          onFiles={([chosen]) => {
            setFile(chosen ?? null);
            setSubmitError(null);
          }}
          onReject={() => {
            setSubmitError("Choose an audio file");
          }}
        />
      )}
      <FormError message={submitError} />
      <form.AppForm>
        <form.SubmitButton className="self-start" pendingLabel="Uploading...">
          Add audio track
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

interface AudioTracksCardProps {
  videoId: string;
  /** Only a ready video with a picture and no encryption takes uploaded tracks. */
  canAddTracks: boolean;
  canManage: boolean;
}

/** The audio tracks viewers can pick in the player, and the form to add one (TX-30, MKT-09). */
export function AudioTracksCard({ videoId, canAddTracks, canManage }: AudioTracksCardProps) {
  const { id: orgId } = useActiveOrg();
  const tracks = useQuery(audioTracksQueryOptions(orgId, videoId));
  const update = useUpdateAudioTrack(videoId);
  const remove = useDeleteAudioTrack(videoId);
  const [deleting, setDeleting] = useState<AudioTrack | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Audio tracks</CardTitle>
        <CardDescription>
          Viewers pick one in the player&apos;s audio menu. Every track of the uploaded file is kept; add dubs, other
          languages or an audio description here.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {tracks.isPending ? <Skeleton className="h-12 w-full" /> : null}
        {tracks.isError ? (
          <ErrorState
            title="Could not load the audio tracks"
            error={tracks.error}
            onRetry={() => {
              void tracks.refetch();
            }}
          />
        ) : null}
        {tracks.data && tracks.data.length === 0 ? (
          <p className="text-muted-foreground text-sm">The file&apos;s own audio only.</p>
        ) : null}
        {tracks.data && tracks.data.length > 0 ? (
          <ul className="divide-y" aria-label="Audio tracks">
            {tracks.data.map((track) => (
              <AudioTrackRow
                key={track.id}
                track={track}
                canManage={canManage}
                onMakeDefault={(chosen) => {
                  update.mutate({ trackId: chosen.id, patch: { isDefault: true } });
                }}
                onDelete={setDeleting}
              />
            ))}
          </ul>
        ) : null}
        {canManage && canAddTracks ? <AddAudioTrackForm videoId={videoId} /> : null}
      </CardContent>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete this audio track?"
        description={`${deleting?.name ?? "The track"} leaves the player's audio menu and its files are deleted. This cannot be undone.`}
        confirmLabel="Delete track"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null);
            },
          });
        }}
      />
    </Card>
  );
}
