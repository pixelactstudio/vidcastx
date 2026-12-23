import { useEffect, useRef, useState } from "react";

import { Button } from "@vidcastx/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { VideoDetail } from "#app/features/videos/types";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { SaveBar } from "#app/components/save-bar";
import { SectionHeading } from "#app/components/section";
import { useUpdateVideo } from "#app/features/videos/api/video-mutations";
import { buildVideoPatch, detailsFromVideo } from "#app/features/videos/utils/video-patch";
import { VideoDetailsSchema } from "#app/features/videos/validator/video-schema";
import { errorMessage } from "#app/lib/api-error";

function audioDescriptionValue(value: string): "" | "included" | "not_needed" {
  return value === "included" || value === "not_needed" ? value : "";
}

const VISIBILITY_HINTS = {
  public: "Anyone with the link can watch.",
  private: "Only people you let in can watch.",
};

/** Everything about a video that its people write, saved by one bar. */
export function VideoDetailsForm({ video, onDone }: { video: VideoDetail; onDone: () => void }) {
  const update = useUpdateVideo(video.id);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // The button that opened the form is gone, so focus comes here and not to the top of the page.
  useEffect(() => {
    formRef.current?.focus({ preventScroll: true });
  }, []);

  const form = useAppForm({
    defaultValues: detailsFromVideo(video),
    validators: { onSubmit: VideoDetailsSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      const patch = buildVideoPatch(video, value);
      if (Object.keys(patch).length === 0) {
        onDone();
        return;
      }
      try {
        await update.mutateAsync(patch);
        onDone();
      } catch (error) {
        // useUpdateVideo already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not save the video"));
      }
    },
  });

  return (
    <form
      id="video-details"
      ref={formRef}
      tabIndex={-1}
      aria-label="Edit details"
      noValidate
      className="flex max-w-140 flex-col gap-5 outline-none [&_#passthrough]:min-h-15.5 [&_textarea]:min-h-21"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Subscribe selector={(state) => state.isDefaultValue}>
        {(untouched) => (
          <SectionHeading
            title="Edit details"
            className="-mb-1"
            actions={
              untouched ? (
                <Button type="button" variant="ghost" onClick={onDone}>
                  Cancel
                </Button>
              ) : null
            }
          />
        )}
      </form.Subscribe>
      <form.AppField name="title">{(field) => <field.TextField label="Title" />}</form.AppField>
      <form.AppField name="description">
        {(field) => <field.TextField label="Description (optional)" multiline />}
      </form.AppField>
      <form.AppField name="tags">
        {(field) => (
          <field.TextField
            label="Tags (optional)"
            description="Separate tags with commas. You can filter the library by them."
          />
        )}
      </form.AppField>
      <form.Field name="visibility">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="visibility">Visibility</FieldLabel>
            <NativeSelect
              id="visibility"
              className="w-full"
              value={field.state.value}
              onChange={(event) => {
                field.handleChange(event.target.value === "public" ? "public" : "private");
              }}
            >
              <NativeSelectOption value="public">Public</NativeSelectOption>
              <NativeSelectOption value="private">Private</NativeSelectOption>
            </NativeSelect>
            <FieldDescription>{VISIBILITY_HINTS[field.state.value]}</FieldDescription>
          </Field>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.values.visibility}>
        {(chosen) =>
          chosen === "private" ? (
            <form.AppField name="scheduledAt">
              {(field) => (
                <field.TextField
                  label="Publish date (optional)"
                  type="datetime-local"
                  description="The video becomes public at this time. Leave empty to keep it private."
                />
              )}
            </form.AppField>
          ) : null
        }
      </form.Subscribe>
      <form.Field name="audioDescription">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="audioDescription">Audio description</FieldLabel>
            <NativeSelect
              id="audioDescription"
              className="w-full"
              value={field.state.value}
              onChange={(event) => {
                field.handleChange(audioDescriptionValue(event.target.value));
              }}
            >
              <NativeSelectOption value="">Not stated</NativeSelectOption>
              <NativeSelectOption value="included">Included</NativeSelectOption>
              <NativeSelectOption value="not_needed">Not needed</NativeSelectOption>
            </NativeSelect>
            <FieldDescription>
              With reviewed captions and an answer here, the video counts as accessible.
            </FieldDescription>
          </Field>
        )}
      </form.Field>
      <div className="flex flex-col gap-0.5 pt-2">
        <h3 className="text-foreground text-base font-semibold">Your own data</h3>
        <p className="text-muted-foreground text-sm">Comes back in the API and in webhooks. Viewers never see it.</p>
      </div>
      <form.AppField name="externalId">
        {(field) => (
          <field.TextField
            label="External ID (optional)"
            description="Your own ID for this video, such as a record in your app."
          />
        )}
      </form.AppField>
      <form.AppField name="passthrough">
        {(field) => <field.TextField label="Passthrough (optional)" multiline description="Up to 1,000 characters." />}
      </form.AppField>
      <form.AppField name="metadata">
        {(field) => (
          <field.TextField label="Metadata (optional)" multiline description="One key=value on each line, up to 50." />
        )}
      </form.AppField>
      <FormError message={submitError} />
      <form.Subscribe
        selector={(state) => ({
          dirty: !state.isDefaultValue,
          saving: state.isSubmitting,
          invalid: Object.values(state.fieldMeta).filter((meta) => meta.errors.length > 0).length,
        })}
      >
        {({ dirty, saving, invalid }) => (
          <SaveBar
            dirty={dirty}
            saving={saving}
            form="video-details"
            invalid={invalid}
            lost="Your changes to this video are lost."
            onDiscard={() => {
              form.reset();
              setSubmitError(null);
            }}
          />
        )}
      </form.Subscribe>
    </form>
  );
}
