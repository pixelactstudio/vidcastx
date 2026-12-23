import type { ReactNode } from "react";

import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Switch } from "@vidcastx/ui/components/switch";

import type { LiveStreamFormApi } from "#app/features/live-streams/hooks/use-live-stream-form";
import { MarkedInput } from "#app/components/invalid-mark";
import { RadioCards } from "#app/components/radio-cards";
import { FolderSelect } from "#app/features/library";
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

/** A short number with its unit behind it. Values out of range stay, so their message can show. */
function UnitField({
  id,
  label,
  unit,
  description,
  max,
  value,
  errors,
  onBlur,
  onChange,
}: {
  id: string;
  label: string;
  unit: string;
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
      <div className="flex items-center gap-2">
        <MarkedInput
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={max}
          wrapperClassName="w-24"
          className="tabular-nums pointer-coarse:h-11"
          aria-invalid={invalid}
          aria-describedby={`${id}-unit ${id}-description`}
          value={numberValue(value)}
          onBlur={onBlur}
          onChange={(event) => {
            onChange(parseNumber(event.target.value));
          }}
        />
        <span id={`${id}-unit`} className="text-muted-foreground text-sm">
          {unit}
        </span>
      </div>
      {invalid ? <FieldError errors={errors} /> : null}
      <FieldDescription id={`${id}-description`}>{description}</FieldDescription>
    </Field>
  );
}

/** A setting that is on or off: its words, then the switch. */
function SwitchRow({
  id,
  label,
  description,
  checked,
  disabled,
  errors = [],
  onCheckedChange,
}: {
  id: string;
  label: string;
  description?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  errors?: ({ message?: string } | undefined)[];
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal" data-invalid={errors.length > 0}>
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {description ? <FieldDescription>{description}</FieldDescription> : null}
        {errors.length > 0 ? <FieldError errors={errors} /> : null}
      </FieldContent>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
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
        <FolderSelect
          label="Folder for recordings"
          description="Each session's recording is saved here as a video."
          value={field.state.value}
          onChange={field.handleChange}
        />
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
          label="Visibility"
          value={field.state.value}
          onChange={field.handleChange}
          className="sm:grid-cols-2"
          options={[
            { value: "private", label: "Private", hint: "Viewers need a signed link." },
            { value: "public", label: "Public", hint: "Anyone with the link can watch." },
          ]}
        />
      )}
    </form.Field>
  );
}

export function ModeField({ form, idPrefix }: FieldGroupProps) {
  return (
    <form.Field name="mode">
      {(field) => (
        <RadioCards
          id={`${idPrefix}-mode`}
          label="Mode"
          value={field.state.value}
          onChange={field.handleChange}
          className="sm:grid-cols-2"
          options={[
            { value: "standard", label: "Standard", hint: "Encoded again, in several qualities." },
            { value: "passthrough", label: "Passthrough", hint: "The encoder's picture as it is, in one quality." },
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
            <div className="flex flex-col gap-1.5">
              <RadioCards
                id={`${idPrefix}-latency`}
                label="Latency"
                value={field.state.value}
                onChange={field.handleChange}
                className="sm:grid-cols-2"
                options={[
                  { value: "standard", label: "Standard", hint: "Viewers are about 6 to 10 s behind." },
                  { value: "low", label: "Low", disabled: captions, hint: "About 2 to 4 s behind." },
                ]}
              />
              {captions ? (
                <p className="text-muted-foreground text-xs">
                  Low latency is off while live captions are on: captions trail live by a few seconds.
                </p>
              ) : null}
            </div>
          )}
        </form.Field>
      )}
    </form.Subscribe>
  );
}

export function WebrtcField({ form, idPrefix }: FieldGroupProps) {
  return (
    <form.Field name="webrtcPlayback">
      {(field) => (
        <SwitchRow
          id={`${idPrefix}-webrtc`}
          label="Playback in under a second over WebRTC"
          description="For small audiences, beside HLS. In the encoder's one quality, and only if this server has WebRTC set up."
          checked={field.state.value}
          onCheckedChange={field.handleChange}
        />
      )}
    </form.Field>
  );
}

export function ReconnectField({ form, idPrefix }: FieldGroupProps) {
  return (
    <form.Field name="reconnectWindowSeconds">
      {(field) => (
        <UnitField
          id={`${idPrefix}-reconnect`}
          label="Reconnect window"
          unit="seconds"
          description="How long the encoder may be gone before the session ends. Back in time, it continues the same session and recording."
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

/**
 * Left out when this server has DVR off (`maxMinutes` 0), unless the stream still has a window from before:
 * the form cannot be saved with it, so there must be a way to set it to 0.
 */
export function DvrField({ form, idPrefix, maxMinutes }: FieldGroupProps & { maxMinutes: number }) {
  const off = maxMinutes <= 0;
  return (
    <form.Field name="dvrWindowMinutes">
      {(field) =>
        off && field.state.value === 0 && !field.state.meta.isDirty ? null : (
          <UnitField
            id={`${idPrefix}-dvr`}
            label="DVR window"
            unit="minutes"
            description={
              off
                ? "How far back viewers can seek while the stream is live. This server has it off now: set it to 0."
                : `How far back viewers can seek while the stream is live. 0 turns it off. This server allows up to ${String(maxMinutes)} minutes.`
            }
            max={maxMinutes}
            value={field.state.value}
            errors={field.state.meta.isTouched ? field.state.meta.errors : []}
            onBlur={field.handleBlur}
            onChange={field.handleChange}
          />
        )
      }
    </form.Field>
  );
}

export function RecordingField({ form, idPrefix }: FieldGroupProps) {
  return (
    <form.Field name="recordingEnabled">
      {(field) => (
        <SwitchRow
          id={`${idPrefix}-recording`}
          label="Record each session as a video"
          checked={field.state.value}
          onCheckedChange={field.handleChange}
        />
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
            {(field) => (
              <SwitchRow
                id={`${idPrefix}-captions`}
                label="Caption the stream as it happens"
                description={
                  latency === "low"
                    ? "Needs standard latency: captions trail live by a few seconds."
                    : "Speech to text, a few seconds behind live. The provider bills it per minute."
                }
                checked={field.state.value}
                disabled={latency === "low" && !field.state.value}
                errors={field.state.meta.errors}
                onCheckedChange={field.handleChange}
              />
            )}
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
            label="External ID (optional)"
            placeholder="event_1234"
            description="Your own ID for this stream, such as a record ID in your app."
          />
        )}
      </form.AppField>
      <form.AppField name="passthrough">
        {(field) => (
          <field.TextField
            label="Passthrough (optional)"
            multiline
            placeholder='{"room":"main"}'
            description="Up to 1,000 characters of your own data. The API and webhooks return it untouched."
          />
        )}
      </form.AppField>
    </>
  );
}
