import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Scissors01 } from "@untitledui/icons";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldError, FieldLabel, FieldTitle } from "@vidcastx/ui/components/field";

import type { VideoDetail } from "#app/features/videos/types";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { TimeInput } from "#app/components/time-input";
import { useCreateClip } from "#app/features/videos/api/video-mutations";
import { ClipRange } from "#app/features/videos/components/clip-range";
import { useStoryboard } from "#app/features/videos/hooks/use-storyboard";
import { ClipSchema } from "#app/features/videos/validator/media-schema";
import { errorMessage } from "#app/lib/api-error";
import { formatDuration } from "#app/lib/format";

/** Make a new video from part of this one, cut on the server from its kept source (MKT-28). */
export function ClipCard({ video }: { video: VideoDetail }) {
  const create = useCreateClip();
  const frames = useStoryboard(video) ?? [];
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const duration = video.duration ?? 0;

  const form = useAppForm({
    defaultValues: { clipStart: 0, clipEnd: Math.floor(duration), clipTitle: "" },
    validators: { onSubmit: ClipSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      setCreated(null);
      try {
        const clip = await create.mutateAsync({
          videoId: video.id,
          start: value.clipStart,
          end: value.clipEnd,
          title: value.clipTitle.trim(),
        });
        setCreated({ id: clip.id, title: clip.title });
      } catch (error) {
        // useCreateClip already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not create the clip"));
      }
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Make a clip</CardTitle>
        <CardDescription>
          A new video cut from this one. No re-upload, it is transcoded from the source.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Subscribe selector={(state) => [state.values.clipStart, state.values.clipEnd] as const}>
            {([start, end]) =>
              duration > 0 ? (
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
              ) : null
            }
          </form.Subscribe>
          <div className="grid grid-cols-3 gap-3">
            <form.Field name="clipStart">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor="clip-start">Start</FieldLabel>
                  <TimeInput id="clip-start" value={field.state.value} onChange={field.handleChange} />
                </Field>
              )}
            </form.Field>
            <form.Field name="clipEnd">
              {(field) => {
                const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={invalid}>
                    <FieldLabel htmlFor="clip-end">End</FieldLabel>
                    <TimeInput id="clip-end" value={field.state.value} onChange={field.handleChange} />
                    {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                  </Field>
                );
              }}
            </form.Field>
            <Field>
              <FieldTitle>Length</FieldTitle>
              <form.Subscribe selector={(state) => state.values.clipEnd - state.values.clipStart}>
                {(length) => (
                  <output className="bg-secondary flex h-9 items-center rounded-md border px-3 font-mono text-sm tabular-nums">
                    {formatDuration(length)}
                  </output>
                )}
              </form.Subscribe>
            </Field>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1">
              <form.AppField name="clipTitle">
                {(field) => <field.TextField label="Title (optional)" placeholder={`${video.title} (clip)`} />}
              </form.AppField>
            </div>
            <form.AppForm>
              <form.SubmitButton pendingLabel="Creating...">
                <Scissors01 />
                Create clip
              </form.SubmitButton>
            </form.AppForm>
          </div>
          <FormError message={submitError} />
          {created ? (
            <p className="text-sm" role="status">
              Clip queued:{" "}
              <Link to="/videos/$videoId" params={{ videoId: created.id }} className="underline">
                {created.title}
              </Link>
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
