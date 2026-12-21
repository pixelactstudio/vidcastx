import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { DiscoverySection } from "#app/features/settings/components/discovery-section";
import { LegalHoldsSection } from "#app/features/settings/components/legal-holds-section";
import { OrganizationExportSection } from "#app/features/settings/components/organization-export-section";
import { RetentionSection } from "#app/features/settings/components/retention-section";

/**
 * The organization's data: exports (DATA-08), retention, legal holds and
 * discovery (MKT-18). Owners and admins only.
 */
export function DataSettingsPage() {
  const { id: orgId, role } = useActiveOrg();
  const canManage = useCanManage();
  const isOwner = role === "owner";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8">
      <PageHeader
        title="Data"
        description="Export what the organization holds, decide how long videos are kept, and hold what must not be deleted."
      />
      {canManage ? (
        <>
          <OrganizationExportSection orgId={orgId} />
          <RetentionSection orgId={orgId} isOwner={isOwner} />
          <LegalHoldsSection orgId={orgId} isOwner={isOwner} />
          <DiscoverySection orgId={orgId} />
        </>
      ) : (
        <RestrictedState what="the organization's data" />
      )}
    </div>
  );
}
