import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { AdminOrganization } from "#app/features/admin/api/admin-api";
import type { PendingAction } from "#app/features/admin/components/shared/admin-confirm";
import {
  adminOrganizationsQueryOptions,
  useDeleteOrganization,
  useSuspendOrganization,
  useUnsuspendOrganization,
} from "#app/features/admin/api/admin-api";
import { DomainsDialog } from "#app/features/admin/components/organizations/domains-dialog";
import { OrganizationTable } from "#app/features/admin/components/organizations/organization-table";
import { AdminConfirm } from "#app/features/admin/components/shared/admin-confirm";
import { AdminList } from "#app/features/admin/components/shared/admin-list";
import { useAdminPaging } from "#app/features/admin/hooks/use-admin-paging";

function videosStop(count: number): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? "video stops" : "videos stop"} playing`;
}

/** Every organization of the server: its domains, suspending, restoring and deleting it. */
export function OrganizationsSection() {
  const paging = useAdminPaging();
  const organizations = useQuery({
    ...adminOrganizationsQueryOptions({ search: paging.searched, offset: paging.offset }),
    placeholderData: keepPreviousData,
  });
  const suspend = useSuspendOrganization();
  const unsuspend = useUnsuspendOrganization();
  const remove = useDeleteOrganization();
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [domainsOf, setDomainsOf] = useState<AdminOrganization | null>(null);

  return (
    <AdminList
      one="organization"
      many="organizations"
      paging={paging}
      total={organizations.data?.total}
      error={organizations.error}
      onRetry={() => {
        void organizations.refetch();
      }}
      hint="The search looks at names and slugs."
      kept="Nothing was changed."
      none={{ title: "No organizations yet", description: "Organizations appear here as people create them." }}
    >
      <OrganizationTable
        organizations={organizations.data?.organizations ?? []}
        loading={organizations.data ? undefined : 8}
        onDomains={setDomainsOf}
        onSuspend={(organization) => {
          const members = organization.memberCount === 1 ? "member" : "members";
          setPending({
            title: `Suspend ${organization.name}?`,
            description: `Its ${organization.memberCount.toLocaleString("en-US")} ${members} and its API keys are refused and its ${videosStop(organization.videoCount)}, until you restore it.`,
            confirmLabel: "Suspend organization",
            refused: "Not suspended",
            run: () => suspend.mutateAsync(organization.id),
          });
        }}
        onRestore={(organization) => {
          unsuspend.mutate(organization.id);
        }}
        onDelete={(organization) => {
          setPending({
            title: `Delete ${organization.name}?`,
            description: `Everyone loses access at once and its ${videosStop(organization.videoCount)}. After 30 days everything in it is gone for good.`,
            confirmLabel: "Delete organization",
            refused: "Not deleted",
            run: () => remove.mutateAsync(organization.id),
          });
        }}
      />
      <DomainsDialog
        organization={domainsOf}
        onClose={() => {
          setDomainsOf(null);
        }}
      />
      <AdminConfirm
        action={pending}
        onClose={() => {
          setPending(null);
        }}
      />
    </AdminList>
  );
}
