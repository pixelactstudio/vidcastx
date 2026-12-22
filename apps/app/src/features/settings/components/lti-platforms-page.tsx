import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DotsHorizontal, GraduationHat01, Plus } from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { LtiPlatform, LtiPlatformList } from "#app/features/settings/api/lti-platforms";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { PageHeader } from "#app/components/page-header";
import { RelativeDate } from "#app/components/relative-date";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import {
  ltiPlatformsQueryOptions,
  useRegisterLtiPlatform,
  useRemoveLtiPlatform,
} from "#app/features/settings/api/lti-platforms";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { LtiPlatformSchema } from "#app/features/settings/validator/lti-platform-schema";

const EMPTY = { name: "", issuer: "", clientId: "", deploymentId: "", authLoginUrl: "", jwksUrl: "" };

function ToolSection({ tool }: { tool: LtiPlatformList["tool"] }) {
  return (
    <SettingsSection
      title="Tool details"
      description="Paste these into the platform when you add Vidcastx as an LTI 1.3 tool (a developer key in Canvas, an external tool in Moodle)."
    >
      <CopyField id="lti-login-url" label="OIDC login URL" value={tool.loginUrl} />
      <CopyField id="lti-launch-url" label="Target link URI and redirect URI" value={tool.launchUrl} />
      <CopyField id="lti-deep-linking-url" label="Deep Linking URL" value={tool.deepLinkingUrl} />
      <CopyField id="lti-jwks-url" label="Public JWK set URL" value={tool.jwksUrl} />
    </SettingsSection>
  );
}

function RegisterSection({ orgId }: { orgId: string }) {
  const register = useRegisterLtiPlatform(orgId);
  const form = useAppForm({
    defaultValues: EMPTY,
    validators: { onSubmit: LtiPlatformSchema },
    onSubmit: async ({ value, formApi }) => {
      const deploymentId = value.deploymentId.trim();
      try {
        await register.mutateAsync({
          name: value.name.trim(),
          issuer: value.issuer.trim(),
          clientId: value.clientId.trim(),
          deploymentId: deploymentId === "" ? null : deploymentId,
          authLoginUrl: value.authLoginUrl.trim(),
          jwksUrl: value.jwksUrl.trim(),
        });
        formApi.reset(EMPTY);
      } catch (error) {
        // The mutation already logged it and showed a toast.
        console.error("learning platform registration failed", error);
      }
    },
  });
  return (
    <div id="register-platform">
      <SettingsSection
        title="Register a platform"
        description="Copy these values from the platform once it has the tool details."
        onSubmit={() => {
          void form.handleSubmit();
        }}
        footer={
          <>
            <SectionHint>An issuer and client ID can be registered once.</SectionHint>
            <form.AppForm>
              <form.SubmitButton pendingLabel="Registering...">Register</form.SubmitButton>
            </form.AppForm>
          </>
        }
      >
        <form.AppField name="name">{(field) => <field.TextField label="Name" placeholder="Canvas" />}</form.AppField>
        <form.AppField name="issuer">
          {(field) => (
            <field.TextField
              label="Issuer"
              placeholder="https://canvas.instructure.com"
              description="The platform's issuer (iss)."
            />
          )}
        </form.AppField>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <form.AppField name="clientId">{(field) => <field.TextField label="Client ID" />}</form.AppField>
          <form.AppField name="deploymentId">
            {(field) => <field.TextField label="Deployment ID" description="Empty: every deployment of this client." />}
          </form.AppField>
        </div>
        <form.AppField name="authLoginUrl">
          {(field) => <field.TextField label="Authentication request URL" placeholder="https://…/authorize" />}
        </form.AppField>
        <form.AppField name="jwksUrl">
          {(field) => <field.TextField label="Platform JWK set URL" placeholder="https://…/jwks" />}
        </form.AppField>
      </SettingsSection>
    </div>
  );
}

function PlatformsSection({ orgId, platforms }: { orgId: string; platforms: LtiPlatform[] }) {
  const remove = useRemoveLtiPlatform(orgId);
  const [removing, setRemoving] = useState<LtiPlatform | null>(null);
  return (
    <SettingsSection title="Registered" description="The tool gets a key pair of its own for each platform.">
      {platforms.length === 0 ? (
        <p className="text-muted-foreground text-sm">No platform is registered yet.</p>
      ) : (
        <ul aria-label="Learning platforms" className="flex flex-col divide-y">
          {platforms.map((platform) => (
            <li key={platform.id} className="flex items-center gap-3 py-3 text-sm first:pt-0 last:pb-0">
              <span
                aria-hidden
                className="bg-background flex size-9 shrink-0 items-center justify-center rounded-lg border"
              >
                <GraduationHat01 className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{platform.name}</p>
                <p className="text-muted-foreground truncate font-mono text-xs">{platform.issuer}</p>
                <p className="text-muted-foreground truncate text-xs">
                  Client {platform.clientId} ·{" "}
                  {platform.deploymentId ? `deployment ${platform.deploymentId}` : "every deployment"}
                </p>
              </div>
              <p className="text-muted-foreground shrink-0 text-xs">
                {platform.lastLaunchAt ? (
                  <>
                    Last launch <RelativeDate value={platform.lastLaunchAt} />
                  </>
                ) : (
                  "No launch yet"
                )}
              </p>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${platform.name}`} />}
                >
                  <DotsHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => {
                      setRemoving(platform);
                    }}
                  >
                    Remove platform
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title="Remove this platform?"
        description="Its course links stop opening at once. Register it again to bring them back; the platform then needs the new key."
        confirmLabel="Remove platform"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, {
            onSuccess: () => {
              setRemoving(null);
            },
          });
        }}
      />
    </SettingsSection>
  );
}

function LtiPlatformsContent({ orgId }: { orgId: string }) {
  const list = useQuery(ltiPlatformsQueryOptions(orgId));
  if (list.isPending) return <Skeleton className="h-64 w-full" />;
  if (list.isError) {
    return (
      <ErrorState
        title="Could not load the learning platforms"
        error={list.error}
        onRetry={() => {
          void list.refetch();
        }}
      />
    );
  }
  return (
    <>
      <PlatformsSection orgId={orgId} platforms={list.data.data} />
      <ToolSection tool={list.data.tool} />
      <RegisterSection orgId={orgId} />
    </>
  );
}

/** Learning platforms (LMS) that open the organization's videos as an LTI 1.3 tool (MKT-26). */
export function LtiPlatformsPage() {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        title="Learning platforms"
        description="Course links from these platforms open their videos. LTI 1.3 with Deep Linking, so teachers pick a video from Vidcastx inside the course editor."
        actions={
          canManage ? (
            <a href="#register-platform" className={buttonVariants()}>
              <Plus />
              Register platform
            </a>
          ) : null
        }
      />
      {canManage ? (
        <LtiPlatformsContent orgId={orgId} />
      ) : (
        <p className="text-muted-foreground text-sm">Only owners and admins manage learning platforms.</p>
      )}
    </div>
  );
}
