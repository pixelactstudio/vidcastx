import type { ReactNode } from "react";
import { useState } from "react";

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldError, FieldLabel } from "@vidcastx/ui/components/field";

import type { VideoDetail } from "#app/features/videos/types";
import { ChipsInput } from "#app/components/chips-input";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateVideo } from "#app/features/videos/api/video-mutations";
import { normalizeTag, tagsToText } from "#app/features/videos/utils/labels";
import { buildVideoPatch, detailsFromVideo } from "#app/features/videos/utils/video-patch";
import { VideoDetailsSchema } from "#app/features/videos/validator/video-schema";
import { errorMessage } from "#app/lib/api-error";

interface VideoDetailsFormProps {
  video: VideoDetail;
  /** Which folder the video is in, and the way to move it. */
  folder?: ReactNode;
}

/** The title, description and tags of a video, as its pages show them. */
export function VideoDetailsForm({ video, folder }: VideoDetailsFormProps) {
  const update = useUpdateVideo(video.id);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { title, description, tags } = detailsFromVideo(video);

  const form = useAppForm({
    defaultValues: { title, description, tags },
    validators: { onSubmit: VideoDetailsSchema },
    onSubmit: async ({ value, formApi }) => {
      setSubmitError(null);
      const patch = buildVideoPatch(video, { ...detailsFromVideo(video), ...value });
      if (Object.keys(patch).length === 0) return;
      try {
        await update.mutateAsync(patch);
        formApi.reset(value);
      } catch (error) {
        // useUpdateVideo already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not save the video"));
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
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
          <CardAction>
            <form.AppForm>
              <form.Subscribe selector={(state) => state.isDirty}>
                {(isDirty) => (
                  <form.SubmitButton variant="outline" disabled={!isDirty} pendingLabel="Saving...">
                    Save changes
                  </form.SubmitButton>
                )}
              </form.Subscribe>
            </form.AppForm>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <form.AppField name="title">{(field) => <field.TextField label="Title" />}</form.AppField>
          <form.AppField name="description">
            {(field) => (
              <field.TextField
                label="Description"
                multiline
                placeholder="What is this video about?"
                description="Shown on the watch page and in oEmbed."
              />
            )}
          </form.AppField>
          <div className="grid gap-4 sm:grid-cols-2">
            <form.Field name="tags">
              {(field) => {
                const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={invalid}>
                    <FieldLabel htmlFor="tags">Tags</FieldLabel>
                    <ChipsInput
                      id="tags"
                      placeholder="Add tag"
                      aria-invalid={invalid}
                      value={field.state.value.split(", ").filter(Boolean)}
                      normalize={normalizeTag}
                      onChange={(next) => {
                        field.handleChange(tagsToText(next));
                      }}
                    />
                    {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                  </Field>
                );
              }}
            </form.Field>
            {folder}
          </div>
          <FormError message={submitError} />
        </CardContent>
      </Card>
    </form>
  );
}
