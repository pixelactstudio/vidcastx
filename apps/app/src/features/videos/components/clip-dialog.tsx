import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";

import type { VideoDetail } from "#app/features/videos/types";
import { DialogCancel } from "#app/components/dialog-parts";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { TimeInput } from "#app/components/time-input";
import { useCreateClip } from "#app/features/videos/api/video-mutations";
import { ClipRange } from "#app/features/videos/components/clip-range";
import { useStoryboard } from "#app/features/videos/hooks/use-storyboard";
import { ClipSchema } from "#app/features/videos/validator/media-schema";
import { errorMessage } from "#app/lib/api-error";
import { formatDuration } from "#app/lib/format";

/** How long the clip is: `48 seconds`, or `1:05` from a minute on. */
function lengthText(seconds: number): string {
  if (seconds >= 60) return formatDuration(seconds);
  const rounded = Math.max(0, Math.round(seconds * 10) / 10);
  return `${String(rounded)} ${rounded === 1 ? "second" : "seconds"}`;
}

function ClipForm({ video, onDone }: { video: VideoDetail; onDone: () => void }) {
  const create = useCreateClip();
  const navigate = useNavigate();
  const frames = useStoryboard(video) ?? [];
  const [submitError, setSubmitError] = useState<string | null>(null);
  const duration = video.duration ?? 0;

  const form = useAppForm({
    defaultValues: { clipStart: 0, clipEnd: Math.floor(duration), clipTitle: "" },
    validators: { onSubmit: ClipSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        const clip = await create.mutateAsync({
          videoId: video.id,
          start: value.clipStart,
          end: value.clipEnd,
          title: value.clipTitle.trim(),
        });
        toast.success("Clip queued", {
          description: "It appears in the same folder.",
          action: {
            label: "Open clip",
            onClick: () => void navigate({ to: "/videos/$videoId", params: { videoId: clip.id } }),
          },
        });
        onDone();
      } catch (error) {
        // useCreateClip already logged and toasted; keep the message in the dialog too.
        setSubmitError(errorMessage(error, "Could not create the clip"));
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
      <FormError message={submitError} />
      <div className="grid grid-cols-2 gap-4">
        <form.Field name="clipStart">
          {(field) => (
            <Field>
              <FieldLabel htmlFor="clip-start">Start</FieldLabel>
              <TimeInput compact id="clip-start" value={field.state.value} onChange={field.handleChange} />
            </Field>
          )}
        </form.Field>
        <form.Field name="clipEnd">
          {(field) => {
            const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor="clip-end">End</FieldLabel>
                <TimeInput compact id="clip-end" value={field.state.value} onChange={field.handleChange} />
                {invalid ? (
                  <FieldError errors={field.state.meta.errors} />
                ) : (
                  <form.Subscribe selector={(state) => state.values.clipEnd - state.values.clipStart}>
                    {(length) => <FieldDescription aria-live="polite">{lengthText(length)}</FieldDescription>}
                  </form.Subscribe>
                )}
              </Field>
            );
          }}
        </form.Field>
      </div>
      <form.AppField name="clipTitle">
        {(field) => <field.TextField label="Title (optional)" placeholder={`${video.title} (clip)`} />}
      </form.AppField>
      {duration > 0 ? (
        <form.Subscribe selector={(state) => [state.values.clipStart, state.values.clipEnd] as const}>
          {([start, end]) => (
            <ClipRange
              duration={duration}
              start={start}
              end={end}
              frames={frames}
              onChange={(range) => {
                form.setFieldValue("clipStart", range.start);
                form.setFieldValue("clipEnd", range.end);
              }}
            />
          )}
        </form.Subscribe>
      ) : null}
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Creating…">Create clip</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

interface ClipDialogProps {
  video: VideoDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Make a new video from part of this one, cut on the server from its kept source (MKT-28). */
export function ClipDialog({ video, open, onOpenChange }: ClipDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Make a clip</DialogTitle>
          <DialogDescription>
            A new video from part of this one, cut from its original file and processed like an upload.
          </DialogDescription>
        </DialogHeader>
        <ClipForm
          video={video}
          onDone={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
