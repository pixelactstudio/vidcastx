import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, Globe01, Plus, RefreshCw01, Trash01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";

import type { AutoJoinRole, OrganizationDomain } from "#app/features/settings/api/organization-domains";
import type { OrganizationDomainValues } from "#app/features/settings/validator/settings-schema";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { twoFactorStatusQueryOptions } from "#app/features/members";
import { organizationSettingsQueryOptions, useActiveOrg } from "#app/features/organizations";
import { useUpdateOrganizationSettings } from "#app/features/settings/api/organization-defaults";
import {
  organizationDomainsQueryOptions,
  useAddOrganizationDomain,
  useRemoveOrganizationDomain,
  useUpdateOrganizationDomain,
  useVerifyOrganizationDomain,
} from "#app/features/settings/api/organization-domains";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { OrganizationDomainSchema } from "#app/features/settings/validator/settings-schema";

const JOIN_ROLE_LABELS: Record<AutoJoinRole, string> = { member: "Member", viewer: "Viewer" };

function isJoinRole(value: string): value is AutoJoinRole {
  return value === "member" || value === "viewer";
}

/** How many members still have to set two-factor sign-in up, with a way to see who. */
function MissingTwoFactor() {
  const { id: orgId } = useActiveOrg();
  const status = useQuery(twoFactorStatusQueryOptions(orgId));
  const missing = status.data?.filter((member) => !member.twoFactorEnabled).length ?? 0;
  if (!status.data || missing === 0) return null;
  return (
    <div className="bg-secondary flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
      <AlertTriangle aria-hidden className="text-warning size-4 shrink-0" />
      <p className="text-muted-foreground min-w-0 flex-1">
        {missing} of {status.data.length} members haven&apos;t set up two-factor sign-in yet.
      </p>
      <Link to="/members" className="text-brand-secondary font-semibold">
        See members
      </Link>
    </div>
  );
}

/** The switch that makes everyone in the organization turn on two-factor sign-in (DATA-09). */
export function RequireTwoFactorSection({ twoFactorEnabled }: { twoFactorEnabled: boolean }) {
  const { id: orgId } = useActiveOrg();
  const settings = useQuery(organizationSettingsQueryOptions(orgId));
  const update = useUpdateOrganizationSettings();
  const required = settings.data?.requireTwoFactor ?? false;
  // Turning it on needs two-factor on your own account; turning it off never does.
  const blocked = !required && !twoFactorEnabled;

  return (
    <SettingsSection
      title="Two-factor sign-in"
      description="Ask everyone to confirm their sign-in with a code from an authenticator app."
      footer={
        <SectionHint>
          {blocked
            ? "Turn on two-factor sign-in for your own account first, under Account settings."
            : "People without it can only open the setup page until they turn it on. API keys keep working."}
        </SectionHint>
      }
    >
      {settings.isPending ? <Skeleton className="h-6 w-56" /> : null}
      {settings.data ? (
        <Field orientation="horizontal">
          <Switch
            id="require-two-factor"
            checked={required}
            disabled={update.isPending || blocked}
            onCheckedChange={(checked) => {
              update.mutate({ requireTwoFactor: checked });
            }}
          />
          <FieldContent>
            <FieldLabel htmlFor="require-two-factor">Require two-factor sign-in for every member</FieldLabel>
            <FieldDescription>
              Members without it are asked to set it up at their next sign-in. Provider sign-in follows the provider.
            </FieldDescription>
          </FieldContent>
        </Field>
      ) : null}
      <MissingTwoFactor />
    </SettingsSection>
  );
}

const NEW_DOMAIN: OrganizationDomainValues = { domain: "", autoJoinRole: "member" };

function AddDomainForm() {
  const add = useAddOrganizationDomain();
  const form = useAppForm({
    defaultValues: NEW_DOMAIN,
    validators: { onSubmit: OrganizationDomainSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await add.mutateAsync({ domain: value.domain.trim().toLowerCase(), autoJoinRole: value.autoJoinRole });
        formApi.reset();
      } catch (error) {
        // The mutation already logged it and showed a toast (a domain another organization holds, usually).
        console.error("domain add failed", error);
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="flex-1">
        <form.AppField name="domain">
          {(field) => <field.TextField label="Email domain" placeholder="example.com" />}
        </form.AppField>
      </div>
      <form.Field name="autoJoinRole">
        {(field) => (
          <Field className="sm:w-44">
            <FieldLabel htmlFor="domain-join-role">Joins as</FieldLabel>
            <NativeSelect
              id="domain-join-role"
              value={field.state.value}
              onChange={(event) => {
                if (isJoinRole(event.target.value)) field.handleChange(event.target.value);
              }}
            >
              <NativeSelectOption value="member">Member</NativeSelectOption>
              <NativeSelectOption value="viewer">Viewer</NativeSelectOption>
            </NativeSelect>
          </Field>
        )}
      </form.Field>
      <form.AppForm>
        <form.SubmitButton pendingLabel="Adding...">
          <Plus />
          Add domain
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

function DomainRow({ domain, onRemove }: { domain: OrganizationDomain; onRemove: () => void }) {
  const verify = useVerifyOrganizationDomain();
  const update = useUpdateOrganizationDomain();

  return (
    <li className="flex flex-col gap-3 py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-3">
        <Globe01 aria-hidden className="text-quaternary size-4" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-sm font-medium">{domain.domain}</p>
          {domain.verified ? null : <p className="text-muted-foreground text-xs">Waiting for the TXT record</p>}
        </div>
        {domain.verified ? <Badge variant="success">Verified</Badge> : <Badge variant="warning">Not verified</Badge>}
        <NativeSelect
          size="sm"
          aria-label={`Role for ${domain.domain}`}
          value={domain.autoJoinRole}
          disabled={update.isPending}
          onChange={(event) => {
            if (isJoinRole(event.target.value)) update.mutate({ id: domain.id, autoJoinRole: event.target.value });
          }}
        >
          {Object.entries(JOIN_ROLE_LABELS).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>
              Joins as {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button size="icon-sm" variant="ghost" aria-label={`Remove ${domain.domain}`} onClick={onRemove}>
          <Trash01 />
        </Button>
      </div>
      {domain.verified ? null : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <CopyField id={`${domain.id}-name`} label="TXT record name" value={domain.verificationRecord.name} />
            <CopyField id={`${domain.id}-value`} label="TXT record value" value={domain.verificationRecord.value} />
          </div>
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            disabled={verify.isPending}
            onClick={() => {
              verify.mutate(domain.id);
            }}
          >
            <RefreshCw01 />
            Check now
          </Button>
        </>
      )}
    </li>
  );
}

/** Email domains: people who sign up with a verified address at one join the organization (CFGP-12). */
export function EmailDomainsSection() {
  const { id: orgId } = useActiveOrg();
  const domains = useQuery(organizationDomainsQueryOptions(orgId));
  const remove = useRemoveOrganizationDomain();
  const [removing, setRemoving] = useState<OrganizationDomain | null>(null);

  return (
    <>
      <SettingsSection
        title="Email domains"
        description="People who sign up with a verified address at one of these domains join this organization."
        footer={
          <SectionHint>
            Add the TXT record at your DNS provider, then press Check now. A domain belongs to one organization.
          </SectionHint>
        }
      >
        {domains.isPending ? <Skeleton className="h-16 w-full" /> : null}
        {domains.isError ? (
          <ErrorState
            title="Could not load the domains"
            error={domains.error}
            onRetry={() => {
              void domains.refetch();
            }}
          />
        ) : null}
        {domains.data && domains.data.length > 0 ? (
          <ul className="divide-y border-b" aria-label="Email domains">
            {domains.data.map((domain) => (
              <DomainRow
                key={domain.id}
                domain={domain}
                onRemove={() => {
                  setRemoving(domain);
                }}
              />
            ))}
          </ul>
        ) : null}
        <AddDomainForm />
      </SettingsSection>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={`Remove ${removing?.domain ?? "this domain"}?`}
        description="New people with an address at it no longer join on their own. Members who joined stay."
        confirmLabel="Remove domain"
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
    </>
  );
}
