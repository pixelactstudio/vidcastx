import type { ReactNode } from "react";

import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Switch } from "@vidcastx/ui/components/switch";

import type { LiveStreamFormApi } from "#app/features/live-streams/hooks/use-live-stream-form";
import { RadioCards } from "#app/components/radio-cards";
import { FolderPicker } from "#app/features/library";
import { CAPTION_LANGUAGES } from "#app/features/live-streams/validator/live-stream-schema";

interface FieldGroupProps {
  form: LiveStreamFormApi;
  /** Keeps element ids unique when two forms could share a page. */
  idPrefix: string;
}

function numberValue(value: number): string {
  return Number.isNaN(value) ? "" : String(value);
}

function parseNumber(raw: string): number {
  return raw === "" ? Number.NaN : Number(raw);
}

function NumberField({
  id,
  label,
  description,
  max,
  value,
  errors,
  onBlur,
  onChange,
}: {
  id: string;
  label: string;
  description: ReactNode;
  max: number;
  value: number;
  /** Empty while the field is fine or untouched. */
  errors: ({ message?: string } | undefined)[];
  onBlur: () => void;
  onChange: (value: number) => void;
}) {
  const invalid = errors.length > 0;
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        aria-invalid={invalid}
        value={numberValue(value)}
        onBlur={onBlur}
        onChange={(event) => {
          onChange(parseNumber(event.target.value));
        }}
      />
      <FieldDescription>{description}</FieldDescription>
      {invalid ? <FieldError errors={errors} /> : null}
    </Field>
  );
}

export function NameField({ form }: FieldGroupProps) {
  return (
    <form.AppField name="name">
      {(field) => <field.TextField label="Name" placeholder="Weekly town hall" />}
    </form.AppField>
  );
}

export function FolderField({ form }: FieldGroupProps) {
  return (
    <form.Field name="folderId">
      {(field) => (
        <Field>
          <FieldLabel>Folder for recordings</FieldLabel>
          <FolderPicker value={field.state.value} onChange={field.handleChange} />
          <FieldDescription>Each session's recording is saved here as a video.</FieldDescription>
        </Field>
      )}
    </form.Field>
  );
}

export function VisibilityField({ form, idPrefix }: FieldGroupProps) {
  return (
    <form.Field name="visibility">
      {(field) => (
        <RadioCards
          id={`${idPrefix}-visibility`}
          label="Visibility and playback"
          value={field.state.value}
          onChange={field.handleChange}
          options={[
            { value: "public", label: "Public", hint: "Anyone with the playback ID or watch link can watch." },
            { value: "private", label: "Private", hint: "Signed playback. Viewers need a signed playback token." },
          ]}
        />
      )}
    </form.Field>
  );
}

export function LatencyField({ form, idPrefix }: FieldGroupProps) {
  return (
    <form.Subscribe selector={(state) => state.values.liveCaptions}>
      {(captions) => (
        <form.Field name="latency">
          {(field) => (
            <RadioCards
              id={`${idPrefix}-latency`}
              label="Latency"
              value={field.state.value}
              onChange={field.handleChange}
              options={[
                { value: "standard", label: "Standard", hint: "Works everywhere. Viewers are about 6–10 s behind." },
                {
                  value: "low",
                  label: "Low-Latency HLS",
                  disabled: captions,
                  hint: captions
                    ? "Off while live captions are on: captions trail live by a few seconds."
                    : "About 2–4 s behind. Suits Q&A and auctions. Applies from the next session.",
                },
              ]}
            />
          )}
        </form.Field>
      )}
    </form.Subscribe>
  );
}

export function ModeField({ form, idPrefix }: FieldGroupProps) {
  return (
    <form.Field name="mode">
      {(field) => (
        <RadioCards
          id={`${idPrefix}-mode`}
          label="Quality"
          value={field.state.value}
          onChange={field.handleChange}
          className="sm:grid-cols-2"
          options={[
            { value: "standard", label: "Standard", hint: "The same quality ladder as videos." },
            { value: "passthrough", label: "Passthrough", hint: "The encoder's stream as is. No transcoding." },
          ]}
        />
      )}
    </form.Field>
  );
}

export function WebrtcField({ form, idPrefix }: FieldGroupProps) {
  return (
    <form.Field name="webrtcPlayback">
      {(field) => (
        <Field orientation="horizontal">
          <Switch id={`${idPrefix}-webrtc`} checked={field.state.value} onCheckedChange={field.handleChange} />
          <FieldContent>
            <FieldLabel htmlFor={`${idPrefix}-webrtc`}>Sub-second playback over WebRTC</FieldLabel>
            <FieldDescription>
              Next to HLS, for small audiences: not cached by a CDN and in the encoder's one quality. Needs WebRTC set
              up on this install.
            </FieldDescription>
          </FieldContent>
        </Field>
      )}
    </form.Field>
  );
}

export function ReconnectField({ form, idPrefix }: FieldGroupProps) {
  return (
    <form.Field name="reconnectWindowSeconds">
      {(field) => (
        <NumberField
          id={`${idPrefix}-reconnect`}
          label="Reconnect window (seconds)"
          description="How long a dropped encoder can rejoin the same session and recording."
          max={1800}
          value={field.state.value}
          errors={field.state.meta.isTouched ? field.state.meta.errors : []}
          onBlur={field.handleBlur}
          onChange={field.handleChange}
        />
      )}
    </form.Field>
  );
}

/** Left out when this server has DVR off (`maxMinutes` 0). */
export function DvrField({ form, idPrefix, maxMinutes }: FieldGroupProps & { maxMinutes: number }) {
  if (maxMinutes <= 0) return null;
  return (
    <form.Field name="dvrWindowMinutes">
      {(field) => (
        <NumberField
          id={`${idPrefix}-dvr`}
          label="DVR window (minutes)"
          description={`How far back viewers can seek. 0 turns it off; this server allows up to ${String(maxMinutes)} minutes.`}
          max={maxMinutes}
          value={field.state.value}
          errors={field.state.meta.isTouched ? field.state.meta.errors : []}
          onBlur={field.handleBlur}
          onChange={field.handleChange}
        />
      )}
    </form.Field>
  );
}

export function RecordingField({ form, idPrefix }: FieldGroupProps) {
  return (
    <form.Field name="recordingEnabled">
      {(field) => (
        <Field orientation="horizontal">
          <Switch id={`${idPrefix}-recording`} checked={field.state.value} onCheckedChange={field.handleChange} />
          <FieldLabel htmlFor={`${idPrefix}-recording`}>Record each session as a video</FieldLabel>
        </Field>
      )}
    </form.Field>
  );
}

export function CaptionFields({ form, idPrefix }: FieldGroupProps) {
  return (
    <>
      <form.Subscribe selector={(state) => state.values.latency}>
        {(latency) => (
          <form.Field name="liveCaptions">
            {(field) => {
              const errors = field.state.meta.errors;
              return (
                <Field orientation="horizontal" data-invalid={errors.length > 0}>
                  <Switch
                    id={`${idPrefix}-captions`}
                    checked={field.state.value}
                    disabled={latency === "low" && !field.state.value}
                    onCheckedChange={field.handleChange}
                  />
                  <FieldContent>
                    <FieldLabel htmlFor={`${idPrefix}-captions`}>Caption the stream as it happens</FieldLabel>
                    <FieldDescription>
                      {latency === "low"
                        ? "Needs standard latency: captions trail live by a few seconds."
                        : "Speech to text, a few seconds behind live. Billed by the speech-to-text provider per minute."}
                    </FieldDescription>
                    {errors.length > 0 ? <FieldError errors={errors} /> : null}
                  </FieldContent>
                </Field>
              );
            }}
          </form.Field>
        )}
      </form.Subscribe>

      <form.Subscribe selector={(state) => state.values.liveCaptions}>
        {(captions) =>
          captions ? (
            <form.Field name="liveCaptionsLanguage">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor={`${idPrefix}-captions-language`}>Spoken language</FieldLabel>
                  <NativeSelect
                    id={`${idPrefix}-captions-language`}
                    className="w-full"
                    value={field.state.value}
                    onChange={(event) => {
                      field.handleChange(event.target.value);
                    }}
                  >
                    {CAPTION_LANGUAGES.map((language) => (
                      <NativeSelectOption key={language.code} value={language.code}>
                        {language.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
              )}
            </form.Field>
          ) : null
        }
      </form.Subscribe>
    </>
  );
}

export function ExternalFields({ form }: FieldGroupProps) {
  return (
    <>
      <form.AppField name="externalId">
        {(field) => (
          <field.TextField
            label="External ID"
            placeholder="event_1234"
            description="Your own ID for this stream, such as a record ID in your app."
          />
        )}
      </form.AppField>
      <form.AppField name="passthrough">
        {(field) => (
          <field.TextField
            label="Passthrough"
            multiline
            placeholder='{"room":"main"}'
            description="Up to 1,000 characters of your own data, returned untouched in the API and webhooks."
          />
        )}
      </form.AppField>
    </>
  );
}
