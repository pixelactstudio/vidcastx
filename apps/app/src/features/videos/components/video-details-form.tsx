import { useState } from "react";
import { ChevronDown } from "lucide-react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@vidcastx/ui/components/collapsible";
import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { VideoDetail } from "#app/features/videos/types";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateVideo } from "#app/features/videos/api/video-mutations";
import { buildVideoPatch, detailsFromVideo } from "#app/features/videos/utils/video-patch";
import { VideoDetailsSchema } from "#app/features/videos/validator/video-schema";
import { errorMessage } from "#app/lib/api-error";

function audioDescriptionValue(value: string): "" | "included" | "not_needed" {
  return value === "included" || value === "not_needed" ? value : "";
}

export function VideoDetailsForm({ video }: { video: VideoDetail }) {
  const update = useUpdateVideo(video.id);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: detailsFromVideo(video),
    validators: { onSubmit: VideoDetailsSchema },
    onSubmit: async ({ value, formApi }) => {
      setSubmitError(null);
      const patch = buildVideoPatch(video, value);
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
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="title">{(field) => <field.TextField label="Title" />}</form.AppField>
      <form.AppField name="description">
        {(field) => <field.TextField label="Description" multiline placeholder="What is this video about?" />}
      </form.AppField>
      <form.AppField name="tags">
        {(field) => (
          <field.TextField
            label="Tags"
            placeholder="onboarding, sales demo"
            description="Separate tags with commas. Filter the library by them."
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
              <NativeSelectOption value="private">Private (signed playback)</NativeSelectOption>
              <NativeSelectOption value="public">Public (anyone with the link)</NativeSelectOption>
            </NativeSelect>
            <FieldDescription>
              Public videos play for anyone with the link. Private videos need a playback token.
            </FieldDescription>
          </Field>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.values.visibility}>
        {(visibility) =>
          visibility === "private" ? (
            <form.AppField name="scheduledAt">
              {(field) => (
                <field.TextField
                  label="Publish on"
                  type="datetime-local"
                  description="The video becomes public at this time, in your time zone. Leave empty to keep it private."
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
              <NativeSelectOption value="included">Included (the video is described)</NativeSelectOption>
              <NativeSelectOption value="not_needed">Not needed (nothing visual to describe)</NativeSelectOption>
            </NativeSelect>
            <FieldDescription>
              With reviewed captions, a stated audio description makes the video count as accessible.
            </FieldDescription>
          </Field>
        )}
      </form.Field>
      <Collapsible
        defaultOpen={
          video.externalId !== null || video.passthrough !== null || Object.keys(video.metadata).length > 0
        }
      >
        <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group/dev flex items-center gap-1 text-xs font-medium">
          <ChevronDown className="size-3.5 transition-transform group-data-panel-open/dev:rotate-180" />
          Developer fields
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-4 pt-4">
          <form.AppField name="externalId">
            {(field) => (
              <field.TextField
                label="External ID"
                placeholder="post_1234"
                description="Your own ID for this video, such as a record ID in your app. Filter the list by it."
              />
            )}
          </form.AppField>
          <form.AppField name="passthrough">
            {(field) => (
              <field.TextField
                label="Passthrough"
                multiline
                placeholder='{"campaign":"launch"}'
                description="Up to 1,000 characters of your own data, returned untouched in the API and webhooks."
              />
            )}
          </form.AppField>
          <form.AppField name="metadata">
            {(field) => (
              <field.TextField
                label="Custom metadata"
                multiline
                placeholder={"customer_id=cus_42\ncourse=onboarding"}
                description="One key=value per line, up to 50 keys. Filter the API list with metadata[key]=value."
              />
            )}
          </form.AppField>
        </CollapsibleContent>
      </Collapsible>
      <FormError message={submitError} />
      <form.AppForm>
        <form.Subscribe selector={(state) => state.isDirty}>
          {(isDirty) => (
            <form.SubmitButton className="self-start" disabled={!isDirty} pendingLabel="Saving...">
              Save changes
            </form.SubmitButton>
          )}
        </form.Subscribe>
      </form.AppForm>
    </form>
  );
}
