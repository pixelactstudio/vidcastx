import { useState } from "react";
import { Plus, XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { Label } from "@vidcastx/ui/components/label";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { RadioGroup, RadioGroupItem } from "@vidcastx/ui/components/radio-group";

import type { VideoDetail } from "#app/features/videos/types";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateVideo } from "#app/features/videos/api/video-mutations";
import { buildVideoPatch, detailsFromVideo } from "#app/features/videos/utils/video-patch";
import { VideoPublishingSchema } from "#app/features/videos/validator/video-schema";
import { errorMessage } from "#app/lib/api-error";

function audioDescriptionValue(value: string): "" | "included" | "not_needed" {
  return value === "included" || value === "not_needed" ? value : "";
}

/** `key=value` lines edited as pairs of boxes. A line without `=` keeps its text as the key. */
function MetadataRows({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const rows = value.split("\n").map((line) => {
    const at = line.indexOf("=");
    return at === -1 ? { key: line, text: "" } : { key: line.slice(0, at), text: line.slice(at + 1) };
  });
  const shown = value === "" ? [] : rows;
  const write = (next: typeof rows) => {
    onChange(next.map((row) => `${row.key}=${row.text}`).join("\n"));
  };
  const change = (index: number, patch: Partial<(typeof rows)[number]>) => {
    write(shown.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  };

  return (
    <div className="flex flex-col gap-2">
      {shown.map((row, index) => {
        const which = `field ${String(index + 1)}`;
        return (
          // Rows have no identity of their own; the position is it while editing.
          <div key={index} className="flex items-center gap-2">
            <Input
              aria-label={`Name of ${which}`}
              placeholder="customer_id"
              className="min-w-0 flex-1 font-mono text-sm"
              value={row.key}
              onChange={(event) => {
                // The first `=` ends the name, so a name cannot hold one.
                change(index, { key: event.target.value.replaceAll("=", "") });
              }}
            />
            <Input
              aria-label={`Value of ${which}`}
              placeholder="cus_42"
              className="min-w-0 flex-1 font-mono text-sm"
              value={row.text}
              onChange={(event) => {
                change(index, { text: event.target.value });
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-quaternary"
              aria-label={`Remove ${which}`}
              onClick={() => {
                write(shown.filter((_, at) => at !== index));
              }}
            >
              <XClose />
            </Button>
          </div>
        );
      })}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={() => {
          write([...shown, { key: "", text: "" }]);
        }}
      >
        <Plus />
        Add a field
      </Button>
    </div>
  );
}

/** Who can watch and from when, the audio description, and the IDs and data of the caller's own app. */
export function VideoPublishingForm({ video }: { video: VideoDetail }) {
  const update = useUpdateVideo(video.id);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { visibility, externalId, passthrough, metadata, audioDescription, scheduledAt } = detailsFromVideo(video);

  const form = useAppForm({
    defaultValues: { visibility, externalId, passthrough, metadata, audioDescription, scheduledAt },
    validators: { onSubmit: VideoPublishingSchema },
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
          <CardTitle>Publishing &amp; your data</CardTitle>
          <CardDescription>Who can watch, when it goes public, and IDs from your app.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <form.Field name="visibility">
            {(field) => (
              <Field>
                <FieldLabel id="visibility-label">Visibility</FieldLabel>
                <RadioGroup
                  aria-labelledby="visibility-label"
                  className="flex flex-wrap gap-x-5 gap-y-2"
                  value={field.state.value}
                  onValueChange={(next) => {
                    field.handleChange(next === "public" ? "public" : "private");
                  }}
                >
                  <Label className="flex items-center gap-2 font-medium">
                    <RadioGroupItem value="private" />
                    Private (signed playback)
                  </Label>
                  <Label className="flex items-center gap-2 font-medium">
                    <RadioGroupItem value="public" />
                    Public (anyone with the link)
                  </Label>
                </RadioGroup>
              </Field>
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.visibility}>
            {(chosen) =>
              chosen === "private" ? (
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
          <form.Field name="metadata">
            {(field) => {
              const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={invalid}>
                  <FieldTitle>Custom metadata</FieldTitle>
                  <MetadataRows value={field.state.value} onChange={field.handleChange} />
                  <FieldDescription>Filter the API list with metadata[name]=value.</FieldDescription>
                  {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                </Field>
              );
            }}
          </form.Field>
          <FormError message={submitError} />
          <form.AppForm>
            <form.Subscribe selector={(state) => state.isDirty}>
              {(isDirty) => (
                <form.SubmitButton className="self-end" disabled={!isDirty} pendingLabel="Saving...">
                  Save publishing
                </form.SubmitButton>
              )}
            </form.Subscribe>
          </form.AppForm>
        </CardContent>
      </Card>
    </form>
  );
}
