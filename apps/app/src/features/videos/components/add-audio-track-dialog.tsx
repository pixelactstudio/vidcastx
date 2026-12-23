import { useState } from "react";
import { MusicNote01 } from "@untitledui/icons";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { FileDropzone } from "@vidcastx/ui/sdk/file-dropzone";

import type { UploadedAudioRole } from "#app/features/videos/api/video-mutations";
import { DialogCancel } from "#app/components/dialog-parts";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useAddAudioTrack } from "#app/features/videos/api/video-mutations";
import { ChosenFile } from "#app/features/videos/components/chosen-file";
import { AUDIO_TRACK_ROLES, AudioTrackUploadSchema } from "#app/features/videos/validator/media-schema";
import { errorMessage } from "#app/lib/api-error";

const DEFAULT_ROLE: UploadedAudioRole = "dub";

function isUploadedRole(value: string): value is UploadedAudioRole {
  return AUDIO_TRACK_ROLES.some((role) => role.value === value);
}

/** Upload an audio file as another track: a language, a dub, commentary or an audio description. */
function AddAudioTrackForm({ videoId, onDone }: { videoId: string; onDone: () => void }) {
  const add = useAddAudioTrack(videoId);
  const [file, setFile] = useState<File | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { trackName: "", trackLanguage: "", trackRole: DEFAULT_ROLE },
    validators: { onSubmit: AudioTrackUploadSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      if (!file) return;
      try {
        await add.mutateAsync({
          file,
          name: value.trackName.trim(),
          language: value.trackLanguage.trim(),
          role: value.trackRole,
        });
        onDone();
      } catch (error) {
        // useAddAudioTrack already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not add the audio track"));
      }
    },
  });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        // Said here, so it shows even when a field is wrong too.
        if (!file) setFileError("Choose an audio file");
        void form.handleSubmit();
      }}
    >
      <FormError message={submitError} />
      {file ? (
        <ChosenFile
          file={file}
          icon={MusicNote01}
          onRemove={() => {
            setFile(null);
          }}
        />
      ) : (
        <div className="flex flex-col gap-1.5">
          <FileDropzone
            accept="audio/*,.m4a,.mp3,.wav,.aac,.flac,.ogg,.opus"
            title="or drop it here"
            description="MP3, M4A, WAV, FLAC and similar"
            buttonLabel="Choose a file"
            onFiles={([chosen]) => {
              setFile(chosen ?? null);
              setFileError(null);
              setSubmitError(null);
            }}
            onReject={() => {
              setFileError("Choose an audio file");
            }}
          />
          <FieldError>{fileError}</FieldError>
        </div>
      )}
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
      <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
        <form.AppField name="trackLanguage">
          {(field) => (
            <field.TextField label="Language (optional)" placeholder="es" description="A code such as es or pt-BR." />
          )}
        </form.AppField>
        <form.AppField name="trackName">
          {(field) => <field.TextField label="Name (optional)" placeholder="Español" />}
        </form.AppField>
      </div>
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Uploading…">Add audio track</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

interface AddAudioTrackDialogProps {
  videoId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddAudioTrackDialog({ videoId, open, onOpenChange }: AddAudioTrackDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add an audio track</DialogTitle>
          <DialogDescription>
            It plays in sync with the video, from its start. Viewers choose it in the player.
          </DialogDescription>
        </DialogHeader>
        <AddAudioTrackForm
          videoId={videoId}
          onDone={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
