import { PageHeader } from "#app/components/page-header";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { DeleteOrganizationSection } from "#app/features/settings/components/organization/delete-organization-section";
import { EmailDomainsSection } from "#app/features/settings/components/organization/email-domains-section";
import { GeneralSection } from "#app/features/settings/components/organization/general-section";
import { MembershipSection } from "#app/features/settings/components/organization/membership-section";
import { TwoFactorRequirementSection } from "#app/features/settings/components/organization/two-factor-requirement";
import { SaveScope } from "#app/features/settings/components/shared/save-scope";

/**
 * The active organization's settings: its name and slug, two-factor and email domains (managers),
 * leaving it, and (for owners) deleting it.
 */
export function OrganizationSettingsPage({ twoFactorEnabled = false }: { twoFactorEnabled?: boolean }) {
  const { id, name, organizations, role } = useActiveOrg();
  const canManage = useCanManage();
  const active = organizations.find((organization) => organization.id === id);

  return (
    <SaveScope>
      <PageHeader title="Organization" description={`Settings for everyone in ${name}.`} />
      <div className="flex flex-col">
        <GeneralSection name={active?.name ?? ""} slug={active?.slug ?? ""} canEdit={canManage} />
        {canManage ? <TwoFactorRequirementSection ownAccountHasIt={twoFactorEnabled} /> : null}
        {canManage ? <EmailDomainsSection /> : null}
        <MembershipSection />
        {role === "owner" ? <DeleteOrganizationSection /> : null}
      </div>
    </SaveScope>
  );
}
