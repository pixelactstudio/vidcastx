import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { InfoCircle } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";

import type {
  OrganizationSettings,
  OrganizationSettingsPatch,
} from "#app/features/settings/utils/organization-defaults";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { PageHeader } from "#app/components/page-header";
import { RadioCards } from "#app/components/radio-cards";
import { FolderPicker } from "#app/features/library";
import { organizationSettingsQueryOptions, useActiveOrg, useCanManage } from "#app/features/organizations";
import { useUpdateOrganizationSettings } from "#app/features/settings/api/organization-defaults";
import { SaveRegistration } from "#app/features/settings/components/save-registration";
import { SettingsSection } from "#app/features/settings/components/settings-section";
import { WatermarkSection } from "#app/features/settings/components/watermark-section";
import { SaveAllContext, useSaveAll } from "#app/features/settings/hooks/use-save-all";
import {
  aiPatch,
  aiValues,
  brandingPatch,
  brandingValues,
  livePatch,
  liveValues,
  mediaPatch,
  mediaValues,
  restrictionsPatch,
  restrictionsValues,
  retentionPatch,
  retentionValues,
  videoPatch,
  videoValues,
  viewerPagesPatch,
  viewerPagesValues,
} from "#app/features/settings/utils/organization-defaults";
import {
  AiDefaultsSchema,
  BrandingSchema,
  LiveDefaultsSchema,
  MediaDefaultsSchema,
  PlaybackRestrictionsSchema,
  RetentionDefaultsSchema,
  VideoDefaultsSchema,
  ViewerPagesSchema,
} from "#app/features/settings/validator/organization-defaults-schema";

interface SectionProps {
  settings: OrganizationSettings;
  canEdit: boolean;
}

/** Saves one section's values and resets its form to what the API stored. */
function useSave() {
  const update = useUpdateOrganizationSettings();
  return async (patch: OrganizationSettingsPatch, reset: () => void) => {
    try {
      await update.mutateAsync(patch);
      reset();
    } catch (error) {
      // The mutation already logged it and showed a toast.
      console.error("settings save failed", error);
    }
  };
}

function numberValue(value: number): string {
  return Number.isNaN(value) ? "" : String(value);
}

function parseNumber(raw: string): number {
  return raw === "" ? Number.NaN : Number(raw);
}

function SwitchRow({
  id,
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  description: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal">
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription>{description}</FieldDescription>
      </FieldContent>
    </Field>
  );
}

const VISIBILITY_OPTIONS = [
  { value: "public", label: "Public", hint: "Anyone with the link" },
  { value: "private", label: "Private", hint: "Signed playback only" },
] as const;

function VideoSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: videoValues(settings),
    validators: { onSubmit: VideoDefaultsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(videoPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      title="New videos"
      description="Where new uploads, imports and live streams go, and who can play them, when the request does not say."
      onSubmit={() => {
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.Field name="defaultFolderId">
          {(field) => (
            <Field>
              <FieldLabel>Default folder</FieldLabel>
              <FolderPicker value={field.state.value} onChange={field.handleChange} />
              <FieldDescription>The library root when no folder is chosen.</FieldDescription>
            </Field>
          )}
        </form.Field>
        <form.Field name="defaultVisibility">
          {(field) => (
            <RadioCards
              id="default-visibility"
              label="Default visibility"
              hideLabel
              className="sm:grid-cols-2"
              value={field.state.value}
              disabled={!canEdit}
              onChange={field.handleChange}
              options={VISIBILITY_OPTIONS}
            />
          )}
        </form.Field>
        <form.Field name="requireReview">
          {(field) => (
            <SwitchRow
              id="require-review"
              label="Review before publishing"
              description="A member's video stays private until an owner or admin approves it. Owners, admins and API keys publish directly."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
      </fieldset>
      <form.Subscribe selector={(state) => state.isDirty}>
        {(isDirty) => (
          <SaveRegistration
            dirty={canEdit && isDirty}
            onSave={() => {
              void form.handleSubmit();
            }}
          />
        )}
      </form.Subscribe>
    </SettingsSection>
  );
}

const MP4_SUPPORT_OPTIONS = ["none", "capped-1080p", "audio-only"] as const;
const MAX_RESOLUTION_OPTIONS = ["", "720", "1080", "1440", "2160"] as const;
const PRESET_OPTIONS = ["economy", "standard", "high"] as const;

function MediaSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: mediaValues(settings),
    validators: { onSubmit: MediaDefaultsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(mediaPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      title="Encoding"
      description="What the transcoder makes of new uploads: downloads, the tallest rendition, extra codecs and encryption."
      onSubmit={() => {
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <form.Field name="defaultMp4Support">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="default-mp4-support">Downloads</FieldLabel>
                <NativeSelect
                  id="default-mp4-support"
                  className="w-full"
                  value={field.state.value}
                  onChange={(event) => {
                    field.handleChange(MP4_SUPPORT_OPTIONS.find((option) => option === event.target.value) ?? "none");
                  }}
                >
                  <NativeSelectOption value="none">None</NativeSelectOption>
                  <NativeSelectOption value="capped-1080p">MP4 (up to 1080p) and M4A audio</NativeSelectOption>
                  <NativeSelectOption value="audio-only">M4A audio only</NativeSelectOption>
                </NativeSelect>
                <FieldDescription>
                  Files viewers can save, served through the playback API under the video&apos;s playback rules.
                </FieldDescription>
              </Field>
            )}
          </form.Field>
          <form.Field name="maxResolution">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="max-resolution">Highest resolution</FieldLabel>
                <NativeSelect
                  id="max-resolution"
                  className="w-full"
                  value={field.state.value}
                  onChange={(event) => {
                    field.handleChange(MAX_RESOLUTION_OPTIONS.find((option) => option === event.target.value) ?? "");
                  }}
                >
                  <NativeSelectOption value="">This server&apos;s default</NativeSelectOption>
                  <NativeSelectOption value="720">720p</NativeSelectOption>
                  <NativeSelectOption value="1080">1080p</NativeSelectOption>
                  <NativeSelectOption value="1440">1440p</NativeSelectOption>
                  <NativeSelectOption value="2160">2160p (4K)</NativeSelectOption>
                </NativeSelect>
                <FieldDescription>
                  Never above the source. 1440p and 4K take far longer to encode and use more storage.
                </FieldDescription>
              </Field>
            )}
          </form.Field>
          <form.Field name="encodingPreset">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="encoding-preset">Quality</FieldLabel>
                <NativeSelect
                  id="encoding-preset"
                  className="w-full"
                  value={field.state.value}
                  onChange={(event) => {
                    field.handleChange(PRESET_OPTIONS.find((option) => option === event.target.value) ?? "standard");
                  }}
                >
                  <NativeSelectOption value="economy">Economy</NativeSelectOption>
                  <NativeSelectOption value="standard">Standard</NativeSelectOption>
                  <NativeSelectOption value="high">High</NativeSelectOption>
                </NativeSelect>
                <FieldDescription>
                  Economy makes smaller files; high spends about 40% more bits on detail.
                </FieldDescription>
              </Field>
            )}
          </form.Field>
        </div>
        <form.Field name="hevcEnabled">
          {(field) => (
            <SwitchRow
              id="hevc-enabled"
              disabled={!canEdit}
              label="HEVC (H.265)"
              description="Smaller files for players that support HEVC, next to H.264. HDR sources keep HDR in them."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="av1Enabled">
          {(field) => (
            <SwitchRow
              id="av1-enabled"
              disabled={!canEdit}
              label="AV1"
              description="Smaller still, but slow to encode. Skipped when this server's FFmpeg has no AV1 encoder."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="hlsEncryption">
          {(field) => (
            <SwitchRow
              id="hls-encryption"
              disabled={!canEdit}
              label="Encrypt segments (AES-128)"
              description="The key is served by the playback API under the video's rules. Not DRM. Encrypted videos get no HEVC or AV1."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
      </fieldset>
      <form.Subscribe selector={(state) => state.isDirty}>
        {(isDirty) => (
          <SaveRegistration
            dirty={canEdit && isDirty}
            onSave={() => {
              void form.handleSubmit();
            }}
          />
        )}
      </form.Subscribe>
    </SettingsSection>
  );
}

function AiSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: aiValues(settings),
    validators: { onSubmit: AiDefaultsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(aiPatch(value), () => {
        formApi.reset(value);
      });
    },
  });
  const serverLanguages = settings.instanceDefaults.captionLanguages;

  return (
    <SettingsSection
      title="AI"
      description="What the AI pipeline does for this organization's videos when one is configured on this server."
      onSubmit={() => {
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.Field name="aiEnabled">
          {(field) => (
            <SwitchRow
              id="ai-enabled"
              disabled={!canEdit}
              label="Run AI on new videos"
              description="Off: no transcript, captions, chapters, summary or search index, automatically or on request."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.aiEnabled}>
          {(enabled) => (
            <>
              <form.Field name="aiCaptions">
                {(field) => (
                  <SwitchRow
                    id="ai-captions"
                    label="Transcripts"
                    description="Every other stage reads the transcript, so turning this off stops the whole run."
                    checked={field.state.value}
                    disabled={!canEdit || !enabled}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>
              <form.Field name="aiChapters">
                {(field) => (
                  <SwitchRow
                    id="ai-chapters"
                    label="Chapters"
                    description="Written by the same LLM call as the summary."
                    checked={field.state.value}
                    disabled={!canEdit || !enabled}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>
              <form.Field name="aiSummary">
                {(field) => (
                  <SwitchRow
                    id="ai-summary"
                    label="Summary"
                    description="A short and a longer summary, with the key points."
                    checked={field.state.value}
                    disabled={!canEdit || !enabled}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>
              <form.Field name="aiTranslation">
                {(field) => (
                  <SwitchRow
                    id="ai-translation"
                    label="Translated captions"
                    description="Adds a caption track in each language below."
                    checked={field.state.value}
                    disabled={!canEdit || !enabled}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>
            </>
          )}
        </form.Subscribe>
        <form.Field name="ownLanguages">
          {(field) => (
            <SwitchRow
              id="ai-own-languages"
              disabled={!canEdit}
              label="Choose this organization's languages"
              description={
                serverLanguages.length > 0
                  ? `Off: the server's languages (${serverLanguages.join(", ")}).`
                  : "Off: the server's languages (none are set)."
              }
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.ownLanguages}>
          {(own) =>
            own ? (
              <form.AppField name="captionLanguages">
                {(field) => (
                  <field.TextField
                    label="Translate into"
                    placeholder="es, fr, pt-BR"
                    description="Language tags separated by commas. Leave empty to translate into none."
                  />
                )}
              </form.AppField>
            ) : null
          }
        </form.Subscribe>
        <p className="bg-secondary text-muted-foreground flex items-center gap-2 rounded-lg border p-3 text-sm">
          <InfoCircle aria-hidden className="size-4 shrink-0" />
          With chapters and summary both off, the LLM step is skipped.
        </p>
      </fieldset>
      <form.Subscribe selector={(state) => state.isDirty}>
        {(isDirty) => (
          <SaveRegistration
            dirty={canEdit && isDirty}
            onSave={() => {
              void form.handleSubmit();
            }}
          />
        )}
      </form.Subscribe>
    </SettingsSection>
  );
}

function RetentionSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: retentionValues(settings),
    validators: { onSubmit: RetentionDefaultsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(retentionPatch(value), () => {
        formApi.reset(value);
      });
    },
  });
  const { trashRetentionDays, sourceRetentionDays, playbackTokenTtlSeconds } = settings.instanceDefaults;
  const sourceDefault = sourceRetentionDays === 0 ? "kept for good" : `${String(sourceRetentionDays)} days`;

  return (
    <SettingsSection
      title="Retention and playback tokens"
      description="Leave a field empty to use the server's default. Retention applies at the next purge, which runs hourly."
      onSubmit={() => {
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.AppField name="trashRetentionDays">
          {(field) => (
            <field.TextField
              label="Keep trashed videos for (days)"
              placeholder={String(trashRetentionDays)}
              description={`1 to 365. Empty: ${String(trashRetentionDays)} days.`}
            />
          )}
        </form.AppField>
        <form.AppField name="sourceRetentionDays">
          {(field) => (
            <field.TextField
              label="Keep source files for (days)"
              placeholder={sourceRetentionDays === 0 ? "Forever" : String(sourceRetentionDays)}
              description={`After a video is ready, its original upload is deleted; the playable renditions stay. 0 keeps sources for good. Retrying, downloads and clips need the source, so after it is deleted you replace the file. Empty: ${sourceDefault}.`}
            />
          )}
        </form.AppField>
        <form.AppField name="playbackTokenTtlMinutes">
          {(field) => (
            <field.TextField
              label="Playback token lifetime (minutes)"
              placeholder={String(playbackTokenTtlSeconds / 60)}
              description={`For tokens minted without a lifetime, up to seven days. Empty: ${String(playbackTokenTtlSeconds / 60)} minutes.`}
            />
          )}
        </form.AppField>
      </fieldset>
      <form.Subscribe selector={(state) => state.isDirty}>
        {(isDirty) => (
          <SaveRegistration
            dirty={canEdit && isDirty}
            onSave={() => {
              void form.handleSubmit();
            }}
          />
        )}
      </form.Subscribe>
    </SettingsSection>
  );
}

function LiveSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: liveValues(settings),
    validators: { onSubmit: LiveDefaultsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(livePatch(value), () => {
        formApi.reset(value);
      });
    },
  });
  const dvrMaxMinutes = Math.floor(settings.instanceDefaults.liveDvrMaxSeconds / 60);

  return (
    <SettingsSection
      title="Live streams"
      description="Settings new live streams start with. Each stream can still change them."
      onSubmit={() => {
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.Field name="liveLatency">
          {(field) => (
            <Field>
              <FieldLabel htmlFor="live-latency">Latency</FieldLabel>
              <NativeSelect
                id="live-latency"
                className="w-full"
                value={field.state.value}
                onChange={(event) => {
                  field.handleChange(event.target.value === "low" ? "low" : "standard");
                }}
              >
                <NativeSelectOption value="standard">Standard (viewers about 6–10 s behind)</NativeSelectOption>
                <NativeSelectOption value="low">Low (Low-Latency HLS, about 2–4 s behind)</NativeSelectOption>
              </NativeSelect>
            </Field>
          )}
        </form.Field>
        {dvrMaxMinutes > 0 ? (
          <form.Field
            name="liveDvrWindowMinutes"
            validators={{
              onChange: ({ value }) =>
                value > dvrMaxMinutes ? `This server allows up to ${String(dvrMaxMinutes)} minutes` : undefined,
            }}
          >
            {(field) => {
              const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor="live-dvr">DVR window (minutes)</FieldLabel>
                  <Input
                    id="live-dvr"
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
                  <FieldDescription>0 turns it off; this server allows up to {dvrMaxMinutes} minutes.</FieldDescription>
                  {invalid ? (
                    <FieldError
                      errors={field.state.meta.errors.map((error) =>
                        typeof error === "string" ? { message: error } : error,
                      )}
                    />
                  ) : null}
                </Field>
              );
            }}
          </form.Field>
        ) : null}
        <form.Field name="liveReconnectWindowSeconds">
          {(field) => {
            const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor="live-reconnect">Reconnect window (seconds)</FieldLabel>
                <Input
                  id="live-reconnect"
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
                <FieldDescription>How long the encoder may be gone before the session ends.</FieldDescription>
                {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
              </Field>
            );
          }}
        </form.Field>
        <form.Field name="liveRecordingEnabled">
          {(field) => (
            <SwitchRow
              id="live-recording"
              disabled={!canEdit}
              label="Record each session as a video"
              description="The recording lands in the stream's folder."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="liveCaptionsEnabled">
          {(field) => (
            <SwitchRow
              id="live-captions"
              disabled={!canEdit}
              label="Live captions"
              description="A stream created with live captions always gets standard latency."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="liveRecordingVisibility">
          {(field) => (
            <Field>
              <FieldLabel htmlFor="live-recording-visibility">Visibility of recordings</FieldLabel>
              <NativeSelect
                id="live-recording-visibility"
                className="w-full"
                value={field.state.value}
                onChange={(event) => {
                  const next = event.target.value;
                  field.handleChange(next === "private" || next === "public" ? next : "stream");
                }}
              >
                <NativeSelectOption value="stream">Same as the stream</NativeSelectOption>
                <NativeSelectOption value="private">Private (signed playback)</NativeSelectOption>
                <NativeSelectOption value="public">Public (public playback)</NativeSelectOption>
              </NativeSelect>
            </Field>
          )}
        </form.Field>
      </fieldset>
      <form.Subscribe selector={(state) => state.isDirty}>
        {(isDirty) => (
          <SaveRegistration
            dirty={canEdit && isDirty}
            onSave={() => {
              void form.handleSubmit();
            }}
          />
        )}
      </form.Subscribe>
    </SettingsSection>
  );
}

function BrandingSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: brandingValues(settings),
    validators: { onSubmit: BrandingSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(brandingPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      title="Branding"
      description="The watch page and embed show the logo and colours, and the name replaces the product's in page titles and oEmbed."
      onSubmit={() => {
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.AppField name="brandName">
          {(field) => <field.TextField label="Display name" placeholder="Acme Studios" />}
        </form.AppField>
        <form.AppField name="brandAccentColor">
          {(field) => (
            <field.TextField
              label="Accent colour"
              placeholder="#3b82f6"
              description="Buttons and links on the watch page."
            />
          )}
        </form.AppField>
        <form.AppField name="brandPlayerColor">
          {(field) => (
            <field.TextField
              label="Player colour"
              placeholder="#3b82f6"
              description="The player's controls. Empty: the accent colour. A link's color parameter still wins."
            />
          )}
        </form.AppField>
        <form.AppField name="brandLogoUrl">
          {(field) => <field.TextField label="Logo URL" placeholder="https://example.com/logo.svg" />}
        </form.AppField>
      </fieldset>
      <form.Subscribe selector={(state) => state.isDirty}>
        {(isDirty) => (
          <SaveRegistration
            dirty={canEdit && isDirty}
            onSave={() => {
              void form.handleSubmit();
            }}
          />
        )}
      </form.Subscribe>
    </SettingsSection>
  );
}

function ViewerPagesSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: viewerPagesValues(settings),
    validators: { onSubmit: ViewerPagesSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(viewerPagesPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      title="Watch page and embeds"
      description="Where this organization's videos can be watched. Each video can override these."
      onSubmit={() => {
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.Field name="watchPageEnabled">
          {(field) => (
            <SwitchRow
              id="watch-page-enabled"
              disabled={!canEdit}
              label="Public watch page"
              description="Off: the /v/ link and oEmbed answer “not found”. The API and the player still play."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="showViewCount">
          {(field) => (
            <SwitchRow
              id="show-view-count"
              disabled={!canEdit}
              label="View counts"
              description="Off: public pages do not show how often a video was viewed."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="embedEnabled">
          {(field) => (
            <SwitchRow
              id="embed-enabled"
              disabled={!canEdit}
              label="Embeds"
              description="Off: the /embed/ link answers “not found”, so no site can frame it."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.AppField name="embedDomains">
          {(field) => (
            <field.TextField
              label="Allowed embed domains"
              multiline
              placeholder={"example.com\n*.example.com"}
              description="One host name per line; *.example.com covers its subdomains. Only these sites can frame the embed or play the videos. Empty: any site."
            />
          )}
        </form.AppField>
      </fieldset>
      <form.Subscribe selector={(state) => state.isDirty}>
        {(isDirty) => (
          <SaveRegistration
            dirty={canEdit && isDirty}
            onSave={() => {
              void form.handleSubmit();
            }}
          />
        )}
      </form.Subscribe>
    </SettingsSection>
  );
}

function RestrictionsSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: restrictionsValues(settings),
    validators: { onSubmit: PlaybackRestrictionsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(restrictionsPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      title="Networks"
      description="Networks that may play this organization's videos. Each video can override these."
      onSubmit={() => {
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.AppField name="ipAllowList">
          {(field) => (
            <field.TextField
              label="Allowed addresses"
              multiline
              placeholder={"203.0.113.0/24\n2001:db8::/32"}
              description="One address or CIDR range per line. Only these networks can play. Empty: every network."
            />
          )}
        </form.AppField>
        <form.AppField name="ipDenyList">
          {(field) => (
            <field.TextField
              label="Blocked addresses"
              multiline
              placeholder="198.51.100.7"
              description="These networks cannot play, even when the allowed list includes them."
            />
          )}
        </form.AppField>
      </fieldset>
      <form.Subscribe selector={(state) => state.isDirty}>
        {(isDirty) => (
          <SaveRegistration
            dirty={canEdit && isDirty}
            onSave={() => {
              void form.handleSubmit();
            }}
          />
        )}
      </form.Subscribe>
    </SettingsSection>
  );
}

/** The organization's defaults for what it creates, its AI, viewer pages, trash, tokens and branding. */
export function OrganizationDefaultsPage() {
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanManage();
  const settings = useQuery(organizationSettingsQueryOptions(orgId));
  const { register, saveAll, dirty } = useSaveAll();

  return (
    <SaveAllContext value={register}>
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-8">
        <PageHeader
          title="Defaults"
          description="What this organization's new videos and live streams start with. API requests can still set each value."
          actions={
            canEdit ? (
              <Button disabled={!dirty} onClick={saveAll}>
                Save changes
              </Button>
            ) : undefined
          }
        />
        {canEdit ? null : <p className="text-muted-foreground text-sm">Only owners and admins can change these.</p>}
        {settings.isPending ? <Skeleton className="h-48 w-full" /> : null}
        {settings.isError ? (
          <ErrorState
            title="Could not load the settings"
            error={settings.error}
            onRetry={() => {
              void settings.refetch();
            }}
          />
        ) : null}
        {settings.data ? (
          <div className="flex flex-col gap-8">
            <VideoSection settings={settings.data} canEdit={canEdit} />
            <MediaSection settings={settings.data} canEdit={canEdit} />
            <WatermarkSection orgId={orgId} canEdit={canEdit} />
            <ViewerPagesSection settings={settings.data} canEdit={canEdit} />
            <RestrictionsSection settings={settings.data} canEdit={canEdit} />
            <AiSection settings={settings.data} canEdit={canEdit} />
            <LiveSection settings={settings.data} canEdit={canEdit} />
            <RetentionSection settings={settings.data} canEdit={canEdit} />
            <BrandingSection settings={settings.data} canEdit={canEdit} />
          </div>
        ) : null}
      </div>
    </SaveAllContext>
  );
}
