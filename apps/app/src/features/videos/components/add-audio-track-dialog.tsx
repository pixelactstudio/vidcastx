import { useState } from "react";
import { FileAudio, Volume2 } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { FileDropzone } from "@vidcastx/ui/sdk/file-dropzone";

import type { UploadedAudioRole } from "#app/features/videos/api/video-mutations";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useAddAudioTrack } from "#app/features/videos/api/video-mutations";
import { ChosenFile } from "#app/features/videos/components/chosen-file";
import { AUDIO_TRACK_ROLES, AudioTrackUploadSchema } from "#app/features/videos/validator/media-schema";
import { errorMessage } from "#app/lib/api-error";

const DEFAULT_ROLE: UploadedAudioRole = "alternate";

function isUploadedRole(value: string): value is UploadedAudioRole {
  return AUDIO_TRACK_ROLES.some((role) => role.value === value);
}

/** Upload an audio file as another track: a language, a dub, commentary or an audio description. */
function AddAudioTrackForm({ videoId, onDone }: { videoId: string; onDone: () => void }) {
  const add = useAddAudioTrack(videoId);
  const [file, setFile] = useState<File | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { trackName: "", trackLanguage: "", trackRole: DEFAULT_ROLE },
    validators: { onSubmit: AudioTrackUploadSchema },
    onSubmit: async ({ value }) => {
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
        onDone();
      } catch (error) {
        // useAddAudioTrack already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not add the audio track"));
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {file ? (
        <ChosenFile
          file={file}
          icon={FileAudio}
          onRemove={() => {
            setFile(null);
          }}
        />
      ) : (
        <FileDropzone
          accept="audio/*,.m4a,.mp3,.wav,.aac,.flac,.ogg,.opus"
          title="Audio file"
          description="MP3, M4A, WAV, FLAC and similar."
          buttonLabel="Choose file"
          onFiles={([chosen]) => {
            setFile(chosen ?? null);
            setSubmitError(null);
          }}
          onReject={() => {
            setSubmitError("Choose an audio file");
          }}
        />
      )}
      <div className="grid grid-cols-2 gap-3">
        <form.AppField name="trackName">
          {(field) => <field.TextField label="Name (optional)" placeholder="Español" />}
        </form.AppField>
        <form.AppField name="trackLanguage">
          {(field) => (
            <field.TextField label="Language (optional)" placeholder="es" description="A code such as es or pt-BR." />
          )}
        </form.AppField>
      </div>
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
      <FormError message={submitError} />
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Uploading...">Upload</form.SubmitButton>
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
      <DialogContent className="sm:max-w-lg">
        <DialogIconHeader icon={Volume2}>
          <DialogTitle>Add audio track</DialogTitle>
          <DialogDescription>
            An alternate language or a described version. It plays in sync with the video, from its start.
          </DialogDescription>
        </DialogIconHeader>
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
