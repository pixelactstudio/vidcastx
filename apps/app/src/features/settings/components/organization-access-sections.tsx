import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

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
              Applies to sign-in with a password. Provider sign-in follows the provider.
            </FieldDescription>
          </FieldContent>
        </Field>
      ) : null}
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
          <Field className="sm:w-40">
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
        <form.SubmitButton pendingLabel="Adding...">Add domain</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

function DomainRow({ domain, onRemove }: { domain: OrganizationDomain; onRemove: () => void }) {
  const verify = useVerifyOrganizationDomain();
  const update = useUpdateOrganizationDomain();

  return (
    <li className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-medium">{domain.domain}</span>
          {domain.verified ? <Badge>Verified</Badge> : <Badge variant="outline">Not verified</Badge>}
        </div>
        <div className="flex items-center gap-2">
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
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {domain.verified ? null : (
            <Button
              size="sm"
              variant="outline"
              disabled={verify.isPending}
              onClick={() => {
                verify.mutate(domain.id);
              }}
            >
              Verify
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onRemove}>
            Remove
          </Button>
        </div>
      </div>
      {domain.verified ? null : (
        <div className="grid gap-2 sm:grid-cols-2">
          <CopyField id={`${domain.id}-name`} label="TXT record name" value={domain.verificationRecord.name} />
          <CopyField id={`${domain.id}-value`} label="TXT record value" value={domain.verificationRecord.value} />
        </div>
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
            Add the TXT record at your DNS provider, then press Verify. A domain belongs to one organization.
          </SectionHint>
        }
      >
        <AddDomainForm />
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
          <ul className="flex flex-col gap-2" aria-label="Email domains">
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
