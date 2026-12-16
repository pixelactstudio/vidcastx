import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";

import type { VideoViewerSettings } from "#app/features/videos/types";
import type { Override, ViewerAccessValues } from "#app/features/videos/validator/viewer-settings-schema";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateViewerSettings } from "#app/features/videos/api/video-mutations";
import { viewerSettingsQueryOptions } from "#app/features/videos/api/video-queries";
import { viewerAccessPatch, viewerAccessValues } from "#app/features/videos/utils/viewer-settings";
import { viewerAccessSchema } from "#app/features/videos/validator/viewer-settings-schema";

interface ViewerAccessCardProps {
  orgId: string;
  videoId: string;
  /** Private videos only: a public one plays for anyone with its playback ID. */
  isPrivate: boolean;
  /** Changing these needs an owner or admin. */
  canManage: boolean;
}

const ACCESS_LABELS: Record<ViewerAccessValues["access"], string> = {
  token: "Only people with a signed link",
  password: "Anyone with the password",
  members: "Signed-in members of this organization",
};

function accessOf(value: string): ViewerAccessValues["access"] {
  return value === "password" || value === "members" ? value : "token";
}

function overrideOf(value: string): Override {
  return value === "on" || value === "off" ? value : "inherit";
}

function OverrideSelect({
  id,
  label,
  description,
  value,
  inherited,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  value: Override;
  /** What the organization's setting is today. */
  inherited: boolean;
  onChange: (value: Override) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect
        id={id}
        className="w-full"
        value={value}
        onChange={(event) => {
          onChange(overrideOf(event.target.value));
        }}
      >
        <NativeSelectOption value="inherit">Organization default ({inherited ? "on" : "off"})</NativeSelectOption>
        <NativeSelectOption value="on">On</NativeSelectOption>
        <NativeSelectOption value="off">Off</NativeSelectOption>
      </NativeSelect>
      <FieldDescription>{description}</FieldDescription>
    </Field>
  );
}

function SwitchRow({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal">
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription>{description}</FieldDescription>
      </FieldContent>
    </Field>
  );
}

function ViewerAccessForm({
  videoId,
  settings,
  isPrivate,
  canManage,
}: { settings: VideoViewerSettings } & Omit<ViewerAccessCardProps, "orgId">) {
  const update = useUpdateViewerSettings(videoId);
  const form = useAppForm({
    defaultValues: viewerAccessValues(settings),
    validators: { onSubmit: viewerAccessSchema(settings.hasPassword) },
    onSubmit: async ({ value, formApi }) => {
      try {
        const saved = await update.mutateAsync(viewerAccessPatch(value));
        formApi.reset(viewerAccessValues(saved));
      } catch (error) {
        // The mutation already logged it and showed a toast; keep what was typed.
        console.error("viewer settings save failed", error);
      }
    },
  });
  // A video that leaves a switch to its organization shows what it gets today.
  const inherited = settings.effective;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!canManage} className="flex flex-col gap-4">
        <form.Field name="access">
          {(field) => (
            <Field>
              <FieldLabel htmlFor="viewer-access">Who can watch</FieldLabel>
              <NativeSelect
                id="viewer-access"
                className="w-full"
                value={field.state.value}
                onChange={(event) => {
                  field.handleChange(accessOf(event.target.value));
                }}
              >
                {Object.entries(ACCESS_LABELS).map(([value, label]) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <FieldDescription>
                {isPrivate
                  ? "Signed links and your server's tokens always work. Password and members get a short-lived token on the watch page and embed."
                  : "Applies while the video is private. Public videos play for anyone with the link."}
              </FieldDescription>
            </Field>
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.access}>
          {(access) =>
            access === "password" ? (
              <form.AppField name="password">
                {(field) => (
                  <field.TextField
                    label={settings.hasPassword ? "New password" : "Password"}
                    type="password"
                    autoComplete="new-password"
                    description={
                      settings.hasPassword
                        ? "A password is set. Leave this empty to keep it."
                        : "At least 4 characters. Viewers type it on the watch page or embed."
                    }
                  />
                )}
              </form.AppField>
            ) : null
          }
        </form.Subscribe>
        <form.Field name="watchPage">
          {(field) => (
            <OverrideSelect
              id="viewer-watch-page"
              label="Watch page"
              description="The public /v/ link and oEmbed."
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
              label="Embed"
              description="The /embed/ link other sites frame."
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
              label="Choose this video's embed domains"
              description={
                inherited.embedDomains.length > 0 && !field.state.value
                  ? `Off: the organization's (${inherited.embedDomains.join(", ")}).`
                  : "Off: the organization's list."
              }
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.ownDomains}>
          {(own) =>
            own ? (
              <form.AppField name="embedDomains">
                {(field) => (
                  <field.TextField
                    label="Allowed embed domains"
                    multiline
                    placeholder={"example.com\n*.example.com"}
                    description="One host name per line. Only these sites can frame or play the video. Empty: any site."
                  />
                )}
              </form.AppField>
            ) : null
          }
        </form.Subscribe>
        <form.Field name="ownNetworks">
          {(field) => (
            <SwitchRow
              id="viewer-own-networks"
              label="Choose this video's networks"
              description="Off: the organization's allowed and blocked addresses."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.ownNetworks}>
          {(own) =>
            own ? (
              <>
                <form.AppField name="ipAllowList">
                  {(field) => (
                    <field.TextField
                      label="Allowed addresses"
                      multiline
                      placeholder="203.0.113.0/24"
                      description="One address or CIDR range per line. Empty: every network."
                    />
                  )}
                </form.AppField>
                <form.AppField name="ipDenyList">
                  {(field) => (
                    <field.TextField
                      label="Blocked addresses"
                      multiline
                      placeholder="198.51.100.7"
                      description="These networks cannot play, even when allowed above."
                    />
                  )}
                </form.AppField>
              </>
            ) : null
          }
        </form.Subscribe>
        {canManage ? (
          <form.AppForm>
            <form.Subscribe selector={(state) => state.isDirty}>
              {(isDirty) => (
                <form.SubmitButton disabled={!isDirty} pendingLabel="Saving...">
                  Save
                </form.SubmitButton>
              )}
            </form.Subscribe>
          </form.AppForm>
        ) : (
          <p className="text-muted-foreground text-xs">Only owners and admins can change these.</p>
        )}
      </fieldset>
    </form>
  );
}

/** Who may watch the video and where: password, members only, its pages, embed domains and networks. */
export function ViewerAccessCard({ orgId, videoId, isPrivate, canManage }: ViewerAccessCardProps) {
  const settings = useQuery(viewerSettingsQueryOptions(orgId, videoId));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Viewer access</CardTitle>
        <CardDescription>Who can watch this video, and on which sites and networks.</CardDescription>
      </CardHeader>
      <CardContent>
        {settings.isPending ? <Skeleton className="h-40 w-full" /> : null}
        {settings.isError ? (
          <ErrorState
            title="Could not load the viewer settings"
            error={settings.error}
            onRetry={() => {
              void settings.refetch();
            }}
          />
        ) : null}
        {settings.data ? (
          <ViewerAccessForm videoId={videoId} settings={settings.data} isPrivate={isPrivate} canManage={canManage} />
        ) : null}
      </CardContent>
    </Card>
  );
}
