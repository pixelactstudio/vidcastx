import type { ReactNode } from "react";
import { useSelector } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";
import { PasswordField } from "@vidcastx/ui/sdk/password-field";

import type { RadioCardOption } from "#app/components/radio-cards";
import type { VideoDetail, VideoViewerSettings } from "#app/features/videos/types";
import type { Override, ViewerAccessValues } from "#app/features/videos/validator/viewer-settings-schema";
import { ErrorState } from "#app/components/error-state";
import { Fact, FactList } from "#app/components/facts";
import { useAppForm } from "#app/components/form/use-app-form";
import { Notice } from "#app/components/notice";
import { RadioCards } from "#app/components/radio-cards";
import { SaveBar } from "#app/components/save-bar";
import { Section } from "#app/components/section";
import { SettingRow } from "#app/components/setting-row";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { useUpdateVideo, useUpdateViewerSettings } from "#app/features/videos/api/video-mutations";
import { viewerSettingsQueryOptions } from "#app/features/videos/api/video-queries";
import { PlaybackIds } from "#app/features/videos/components/playback-ids";
import { SignedLinks } from "#app/features/videos/components/signed-links";
import { useReportDirty } from "#app/features/videos/hooks/use-report-dirty";
import { viewerAccessPatch, viewerAccessValues } from "#app/features/videos/utils/viewer-settings";
import { viewerAccessSchema } from "#app/features/videos/validator/viewer-settings-schema";
import { formatDateTime } from "#app/lib/format";
import { useHydrated } from "#app/lib/use-hydrated";

type Access = ViewerAccessValues["access"];

const ACCESS_OPTIONS = [
  { value: "public", label: "Public", hint: "Anyone with the link can watch." },
  { value: "token", label: "Signed links", hint: "Only people who get a signed link." },
  { value: "password", label: "Password", hint: "Anyone who knows the password." },
  { value: "members", label: "Members", hint: "Signed-in members of this organization." },
] as const satisfies readonly RadioCardOption<Access>[];

/** Who may watch, in one line, for people who cannot change it. */
const ACCESS_FACTS = {
  public: "Public, anyone with the link",
  token: "Private, only people with a signed link",
  password: "Private, anyone with the password",
  members: "Private, members of this organization",
} as const satisfies Record<Access, string>;

function overrideOf(value: string): Override {
  return value === "on" || value === "off" ? value : "inherit";
}

function OverrideSelect({
  id,
  title,
  description,
  value,
  inherited,
  onChange,
}: {
  id: string;
  title: string;
  description: string;
  value: Override;
  /** What the organization's setting is today. */
  inherited: boolean;
  onChange: (value: Override) => void;
}) {
  return (
    <SettingRow title={title} description={description} htmlFor={id} stacked>
      <NativeSelect
        id={id}
        className="w-50 max-md:w-full"
        value={value}
        onChange={(event) => {
          onChange(overrideOf(event.target.value));
        }}
      >
        <NativeSelectOption value="inherit">Default ({inherited ? "on" : "off"})</NativeSelectOption>
        <NativeSelectOption value="on">On</NativeSelectOption>
        <NativeSelectOption value="off">Off</NativeSelectOption>
      </NativeSelect>
    </SettingRow>
  );
}

function SwitchRow({
  id,
  title,
  description,
  checked,
  onChange,
  children,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** What the switch opens. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <SettingRow title={title} description={description} htmlFor={id}>
        <Switch id={id} checked={checked} onCheckedChange={onChange} />
      </SettingRow>
      {children}
    </div>
  );
}

function ReadOnlyAccess({ video, settings }: { video: VideoDetail; settings: VideoViewerSettings }) {
  const { effective } = settings;
  const networks = [
    effective.ipAllowList.length > 0 && `Allowed: ${effective.ipAllowList.join(", ")}`,
    effective.ipDenyList.length > 0 && `Blocked: ${effective.ipDenyList.join(", ")}`,
  ].filter(Boolean);
  return (
    <>
      <Section title="Who can watch">
        <FactList labelWidth={124}>
          <Fact label="Visibility">{ACCESS_FACTS[video.visibility === "public" ? "public" : settings.access]}</Fact>
        </FactList>
      </Section>
      <Section title="Where it plays">
        <FactList labelWidth={124}>
          <Fact label="Watch page">{effective.watchPage ? "On" : "Off"}</Fact>
          <Fact label="Embed">{effective.embed ? "On" : "Off"}</Fact>
          <Fact label="Sites">{effective.embedDomains.join(", ") || "Any site"}</Fact>
          <Fact label="Networks">{networks.join("; ") || "Every network"}</Fact>
        </FactList>
      </Section>
    </>
  );
}

function AccessForm({
  video,
  settings,
  onChangeSchedule,
  onDirtyChange,
}: {
  video: VideoDetail;
  settings: VideoViewerSettings;
  onChangeSchedule: () => void;
  onDirtyChange: AccessTabProps["onDirtyChange"];
}) {
  const update = useUpdateViewerSettings(video.id);
  const updateVideo = useUpdateVideo(video.id);
  const hydrated = useHydrated();
  const form = useAppForm({
    defaultValues: viewerAccessValues(settings, video.visibility),
    validators: { onSubmit: viewerAccessSchema(settings.hasPassword) },
    onSubmit: async ({ value, formApi }) => {
      const visibility = value.access === "public" ? "public" : "private";
      try {
        // Closing comes before the rest, and opening after it, so the video is never more open than asked.
        if (visibility === "private" && video.visibility === "public") await updateVideo.mutateAsync({ visibility });
        const saved = await update.mutateAsync(viewerAccessPatch(value));
        if (visibility === "public" && video.visibility !== "public") await updateVideo.mutateAsync({ visibility });
        formApi.reset(viewerAccessValues(saved, visibility));
      } catch (error) {
        // The mutation already logged it and showed a toast; keep what was chosen.
        console.error("access settings save failed", error);
      }
    },
  });
  useReportDirty(
    useSelector(form.store, (state) => !state.isDefaultValue),
    onDirtyChange,
  );
  // A video that leaves a switch to its organization shows what it gets today.
  const inherited = settings.effective;
  const orgSites = inherited.embedDomains.length > 0 ? `(${inherited.embedDomains.join(", ")})` : null;

  return (
    <>
      <form
        id="viewer-access"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        {video.visibility === "private" && video.scheduledAt ? (
          <Notice
            title={`Becomes public on ${formatDateTime(video.scheduledAt, hydrated ? undefined : "UTC")}`}
            action={
              <Button type="button" variant="outline" size="xs" onClick={onChangeSchedule}>
                Change
              </Button>
            }
          >
            Until then only people you let in can watch.
          </Notice>
        ) : null}
        <form.Field name="access">
          {(field) => (
            // The group's name reads as the section's title.
            <div className="[&>div]:gap-4 [&>div>label:first-child]:text-base [&>div>label:first-child]:font-semibold">
              <RadioCards
                id="viewer-access"
                label="Who can watch"
                className="md:grid-cols-2"
                value={field.state.value}
                options={ACCESS_OPTIONS}
                onChange={field.handleChange}
              />
            </div>
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.access}>
          {(access) =>
            access === "password" ? (
              <form.Field name="password">
                {(field) => {
                  const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
                  return (
                    <Field data-invalid={invalid} className="max-w-90">
                      <FieldLabel htmlFor="viewer-password">
                        {settings.hasPassword ? "New password (optional)" : "Password"}
                      </FieldLabel>
                      <PasswordField
                        id="viewer-password"
                        name={field.name}
                        autoComplete="new-password"
                        value={field.state.value}
                        onValueChange={field.handleChange}
                        onBlur={field.handleBlur}
                        invalid={invalid}
                        aria-describedby={invalid ? undefined : "viewer-password-help"}
                      />
                      {invalid ? (
                        <FieldError errors={field.state.meta.errors} />
                      ) : (
                        <FieldDescription id="viewer-password-help">
                          {settings.hasPassword
                            ? "A password is set. Leave this empty to keep it."
                            : "At least 4 characters. Viewers type it on the watch page or in the embed."}
                        </FieldDescription>
                      )}
                    </Field>
                  );
                }}
              </form.Field>
            ) : null
          }
        </form.Subscribe>
      </form>
      {video.visibility === "private" ? <SignedLinks video={video} /> : null}
      <Section title="Where it plays">
        <form.Field name="watchPage">
          {(field) => (
            <OverrideSelect
              id="viewer-watch-page"
              title="Watch page"
              description="The public link, and the preview other sites show for it."
              value={field.state.value}
              inherited={inherited.watchPage}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="embed">
          {(field) => (
            <OverrideSelect
              id="viewer-embed"
              title="Embed"
              description="The player on other sites."
              value={field.state.value}
              inherited={inherited.embed}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="ownDomains">
          {(field) => (
            <SwitchRow
              id="viewer-own-domains"
              title="Own list of sites"
              description={
                field.state.value
                  ? "On: only these sites may show this video."
                  : `Off: the list of the organization${orgSites ? ` ${orgSites}.` : ", which allows any site."}`
              }
              checked={field.state.value}
              onChange={field.handleChange}
            >
              {field.state.value ? (
                <form.AppField name="embedDomains">
                  {(domains) => (
                    <domains.TextField
                      label="Allowed sites"
                      multiline
                      placeholder="example.com"
                      description="One host name on each line. Leave it empty to allow any site."
                    />
                  )}
                </form.AppField>
              ) : null}
            </SwitchRow>
          )}
        </form.Field>
        <form.Field name="ownNetworks">
          {(field) => (
            <SwitchRow
              id="viewer-own-networks"
              title="Own list of networks"
              description={
                field.state.value
                  ? "On: only for this video."
                  : "Off: the allowed and blocked addresses of the organization."
              }
              checked={field.state.value}
              onChange={field.handleChange}
            >
              {field.state.value ? (
                <>
                  <form.AppField name="ipAllowList">
                    {(allowed) => (
                      <allowed.TextField
                        label="Allowed addresses"
                        multiline
                        placeholder="203.0.113.0/24"
                        description="One address or range on each line. Empty: every network."
                      />
                    )}
                  </form.AppField>
                  <form.AppField name="ipDenyList">
                    {(blocked) => (
                      <blocked.TextField
                        label="Blocked addresses"
                        multiline
                        placeholder="198.51.100.7"
                        description="These can’t play, even when they are allowed above."
                      />
                    )}
                  </form.AppField>
                </>
              ) : null}
            </SwitchRow>
          )}
        </form.Field>
      </Section>
      <PlaybackIds videoId={video.id} canManage />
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
            invalid={invalid}
            form="viewer-access"
            lost="Your changes to this video are lost."
            onDiscard={() => {
              form.reset();
            }}
          />
        )}
      </form.Subscribe>
    </>
  );
}

interface AccessTabProps {
  video: VideoDetail;
  /** Opens the publish date, which is edited with the details. */
  onChangeSchedule: () => void;
  /** Told while there are unsaved changes. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Who may watch the video and where it plays, its signed links and its playback IDs. */
export function AccessTab({ video, onChangeSchedule, onDirtyChange }: AccessTabProps) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const settings = useQuery(viewerSettingsQueryOptions(orgId, video.id));

  let body: ReactNode = <Skeleton className="h-80 w-full rounded-xl" />;
  if (settings.data) {
    body = canManage ? (
      <AccessForm
        video={video}
        settings={settings.data}
        onChangeSchedule={onChangeSchedule}
        onDirtyChange={onDirtyChange}
      />
    ) : (
      <>
        <ReadOnlyAccess video={video} settings={settings.data} />
        <PlaybackIds videoId={video.id} canManage={false} />
        <p className="text-muted-foreground text-sm">
          Only owners and admins can change these.
          {video.canEdit ? " You can change the visibility under Details." : ""}
        </p>
      </>
    );
  } else if (settings.isError) {
    body = (
      <>
        <Section title="Who can watch">
          <ErrorState
            title="The access settings could not be loaded"
            description="The server did not answer. Nothing is lost."
            error={settings.error}
            onRetry={() => {
              void settings.refetch();
            }}
          />
        </Section>
        <PlaybackIds videoId={video.id} canManage={canManage} />
      </>
    );
  }

  return <div className="flex flex-col gap-8">{body}</div>;
}
