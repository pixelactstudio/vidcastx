import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { buttonVariants } from "@vidcastx/ui/components/button";

import { useAppForm } from "#app/components/form/use-app-form";
import { Notice } from "#app/components/notice";
import { SettingsSection } from "#app/components/settings-section";
import { twoFactorStatusQueryOptions } from "#app/features/members";
import { organizationSettingsQueryOptions, useActiveOrg } from "#app/features/organizations";
import { useUpdateOrganizationSettings } from "#app/features/settings/api/organization-defaults";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { SwitchRow } from "#app/features/settings/components/shared/switch-row";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";

/** How many members still have to set two-factor sign-in up, with a way to see who. */
function MissingTwoFactor() {
  const { id: orgId } = useActiveOrg();
  const status = useQuery(twoFactorStatusQueryOptions(orgId));
  const missing = status.data?.filter((member) => !member.twoFactorEnabled).length ?? 0;
  if (!status.data || missing === 0) return null;
  return (
    <Notice
      action={
        <Link to="/members" className={buttonVariants({ variant: "outline", size: "xs" })}>
          See members
        </Link>
      }
    >
      {missing} of {status.data.length} members haven&apos;t set up two-factor sign-in yet.
    </Notice>
  );
}

function RequirementForm({ required, ownAccountHasIt }: { required: boolean; ownAccountHasIt: boolean }) {
  const update = useUpdateOrganizationSettings({ id: "organization-saved", title: "Organization saved" });
  const form = useAppForm({
    defaultValues: { requireTwoFactor: required },
    onSubmit: async ({ value, formApi }) => {
      try {
        await update.mutateAsync(value);
        formApi.reset(value);
      } catch (error) {
        // The mutation already logged it and showed a toast.
        console.error("two-factor requirement save failed", error);
      }
    },
  });
  // Turning it on needs two-factor on your own account; turning it off never does.
  const blocked = !required && !ownAccountHasIt;

  return (
    <SectionForm>
      <form.Field name="requireTwoFactor">
        {(field) => (
          <SwitchRow
            title="Require it for every member"
            description="For sign-in with a password. People without it can only open the setup page until they turn it on. API keys keep working."
            checked={field.state.value}
            disabled={blocked}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      {blocked ? (
        <Notice
          title="Turn it on for your own account first"
          action={
            <Link to="/settings/account" className={buttonVariants({ variant: "outline", size: "xs" })}>
              Account settings
            </Link>
          }
        >
          Then you can ask everyone else for it.
        </Notice>
      ) : null}
      {required ? <MissingTwoFactor /> : null}
      <form.Subscribe selector={formStatus}>
        {(status) => <SavePart name="Two-factor" {...status} {...formSave(form)} />}
      </form.Subscribe>
    </SectionForm>
  );
}

/** The switch that makes everyone in the organization turn on two-factor sign-in (DATA-09). */
export function TwoFactorRequirementSection({ ownAccountHasIt }: { ownAccountHasIt: boolean }) {
  const { id: orgId } = useActiveOrg();
  const settings = useQuery(organizationSettingsQueryOptions(orgId));

  return (
    <SettingsSection title="Two-factor sign-in" description="Asks everyone for a code from an authenticator app.">
      {settings.isPending ? <RowsSkeleton rows={1} /> : null}
      {settings.isLoadingError ? (
        <LoadError
          title="The setting could not be loaded"
          error={settings.error}
          onRetry={() => {
            void settings.refetch();
          }}
        />
      ) : null}
      {settings.data ? (
        <RequirementForm required={settings.data.requireTwoFactor} ownAccountHasIt={ownAccountHasIt} />
      ) : null}
    </SettingsSection>
  );
}
