import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@vidcastx/ui/components/collapsible";
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Switch } from "@vidcastx/ui/components/switch";

import type { LiveStreamFormApi } from "#app/features/live-streams/hooks/use-live-stream-form";
import { FolderPicker } from "#app/features/library";
import { CAPTION_LANGUAGES } from "#app/features/live-streams/validator/live-stream-schema";

interface LiveStreamFieldsProps {
  form: LiveStreamFormApi;
  /** This server's DVR limit in minutes; 0 hides the DVR field. */
  dvrMaxMinutes: number;
  /** Keeps element ids unique when two forms could share a page. */
  idPrefix: string;
  /** Open the developer fields from the start (a stream that already has some). */
  developerOpen?: boolean;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="text-muted-foreground mb-3 text-[11px] font-medium tracking-wider uppercase">{title}</legend>
      {children}
    </fieldset>
  );
}

function numberValue(value: number): string {
  return Number.isNaN(value) ? "" : String(value);
}

function parseNumber(raw: string): number {
  return raw === "" ? Number.NaN : Number(raw);
}

/** Every setting of a live stream, grouped; shared by the create dialog and the settings card. */
export function LiveStreamFields({ form, dvrMaxMinutes, idPrefix, developerOpen = false }: LiveStreamFieldsProps) {
  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <div className="flex flex-col gap-6">
      <Section title="Basics">
        <form.AppField name="name">
          {(field) => <field.TextField label="Name" placeholder="Weekly town hall" />}
        </form.AppField>

        <form.Field name="folderId">
          {(field) => (
            <Field>
              <FieldLabel>Folder for recordings</FieldLabel>
              <FolderPicker value={field.state.value} onChange={field.handleChange} />
              <FieldDescription>Each session's recording is saved here as a video.</FieldDescription>
            </Field>
          )}
        </form.Field>

        <form.Field name="visibility">
          {(field) => (
            <Field>
              <FieldLabel htmlFor={id("visibility")}>Visibility and playback</FieldLabel>
              <NativeSelect
                id={id("visibility")}
                className="w-full"
                value={field.state.value}
                onChange={(event) => {
                  field.handleChange(event.target.value === "public" ? "public" : "private");
                }}
              >
                <NativeSelectOption value="private">Private (signed playback)</NativeSelectOption>
                <NativeSelectOption value="public">Public (public playback)</NativeSelectOption>
              </NativeSelect>
              <FieldDescription>
                Public streams play for anyone with the playback ID. Private streams need a signed playback token.
              </FieldDescription>
            </Field>
          )}
        </form.Field>
      </Section>

      <Section title="Delivery">
        <form.Field name="mode">
          {(field) => (
            <Field>
              <FieldLabel htmlFor={id("mode")}>Mode</FieldLabel>
              <NativeSelect
                id={id("mode")}
                className="w-full"
                value={field.state.value}
                onChange={(event) => {
                  field.handleChange(event.target.value === "passthrough" ? "passthrough" : "standard");
                }}
              >
                <NativeSelectOption value="standard">Standard (quality ladder)</NativeSelectOption>
                <NativeSelectOption value="passthrough">Passthrough (the encoder's stream as is)</NativeSelectOption>
              </NativeSelect>
              <FieldDescription>
                Standard re-encodes into several qualities. Passthrough costs least but plays in one quality only.
              </FieldDescription>
            </Field>
          )}
        </form.Field>

        <form.Subscribe selector={(state) => state.values.liveCaptions}>
          {(captions) => (
            <form.Field name="latency">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor={id("latency")}>Latency</FieldLabel>
                  <NativeSelect
                    id={id("latency")}
                    className="w-full"
                    value={field.state.value}
                    onChange={(event) => {
                      field.handleChange(event.target.value === "low" ? "low" : "standard");
                    }}
                  >
                    <NativeSelectOption value="standard">Standard (viewers about 6–10 s behind)</NativeSelectOption>
                    <NativeSelectOption value="low" disabled={captions}>
                      Low (Low-Latency HLS, about 2–4 s behind)
                    </NativeSelectOption>
                  </NativeSelect>
                  <FieldDescription>
                    {captions
                      ? "Low latency is off while live captions are on: captions trail live by a few seconds."
                      : "Low latency suits Q&A and auctions. Applies from the next session."}
                  </FieldDescription>
                </Field>
              )}
            </form.Field>
          )}
        </form.Subscribe>

        <form.Field name="webrtcPlayback">
          {(field) => (
            <Field orientation="horizontal">
              <Switch
                id={id("webrtc")}
                checked={field.state.value}
                onCheckedChange={(checked) => {
                  field.handleChange(checked);
                }}
              />
              <FieldContent>
                <FieldLabel htmlFor={id("webrtc")}>Sub-second playback over WebRTC</FieldLabel>
                <FieldDescription>
                  Next to HLS, for small audiences: not cached by a CDN and in the encoder's one quality. Needs WebRTC
                  set up on this install.
                </FieldDescription>
              </FieldContent>
            </Field>
          )}
        </form.Field>
      </Section>

      <Section title="Sessions">
        <form.Field name="reconnectWindowSeconds">
          {(field) => {
            const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor={id("reconnect")}>Reconnect window (seconds)</FieldLabel>
                <Input
                  id={id("reconnect")}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={1800}
                  aria-invalid={invalid}
                  value={numberValue(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(event) => {
                    field.handleChange(parseNumber(event.target.value));
                  }}
                />
                <FieldDescription>
                  How long the encoder may be gone before the session ends. Coming back in time continues the same
                  session and recording.
                </FieldDescription>
                {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
              </Field>
            );
          }}
        </form.Field>

        {dvrMaxMinutes > 0 ? (
          <form.Field name="dvrWindowMinutes">
            {(field) => {
              const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor={id("dvr")}>DVR window (minutes)</FieldLabel>
                  <Input
                    id={id("dvr")}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={dvrMaxMinutes}
                    aria-invalid={invalid}
                    value={numberValue(field.state.value)}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      field.handleChange(parseNumber(event.target.value));
                    }}
                  />
                  <FieldDescription>
                    How far back viewers can seek while the stream is live. 0 turns it off; this server allows up to{" "}
                    {dvrMaxMinutes} minutes.
                  </FieldDescription>
                  {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                </Field>
              );
            }}
          </form.Field>
        ) : null}

        <form.Field name="recordingEnabled">
          {(field) => (
            <Field orientation="horizontal">
              <Switch
                id={id("recording")}
                checked={field.state.value}
                onCheckedChange={(checked) => {
                  field.handleChange(checked);
                }}
              />
              <FieldLabel htmlFor={id("recording")}>Record each session as a video</FieldLabel>
            </Field>
          )}
        </form.Field>
      </Section>

      <Section title="Live captions">
        <form.Subscribe selector={(state) => state.values.latency}>
          {(latency) => (
            <form.Field name="liveCaptions">
              {(field) => {
                const errors = field.state.meta.errors;
                return (
                  <Field orientation="horizontal" data-invalid={errors.length > 0}>
                    <Switch
                      id={id("captions")}
                      checked={field.state.value}
                      disabled={latency === "low" && !field.state.value}
                      onCheckedChange={(checked) => {
                        field.handleChange(checked);
                      }}
                    />
                    <FieldContent>
                      <FieldLabel htmlFor={id("captions")}>Caption the stream as it happens</FieldLabel>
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
                    <FieldLabel htmlFor={id("captions-language")}>Spoken language</FieldLabel>
                    <NativeSelect
                      id={id("captions-language")}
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
      </Section>

      <Collapsible defaultOpen={developerOpen}>
        <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group/dev flex items-center gap-1 text-xs font-medium">
          <ChevronDown className="size-3.5 transition-transform group-data-panel-open/dev:rotate-180" />
          Developer fields
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-4 pt-4">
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
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
