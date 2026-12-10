import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { OrganizationExportSection } from "#app/features/settings/components/organization-export-section";

/** The organization's data: exports (DATA-08). Owners and admins only. */
export function DataSettingsPage() {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Data" description="Export what the organization holds." />
      {canManage ? (
        <OrganizationExportSection orgId={orgId} />
      ) : (
        <RestrictedState what="the organization's data" />
      )}
    </div>
  );
}
