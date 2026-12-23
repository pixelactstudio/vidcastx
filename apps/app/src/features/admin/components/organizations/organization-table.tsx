import type { Column } from "#app/components/data-table";
import type { AdminOrganization } from "#app/features/admin/api/admin-api";
import type { OrganizationActions } from "#app/features/admin/components/organizations/organization-menu";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { StatusBadge } from "#app/components/status-badge";
import { OrganizationMenu } from "#app/features/admin/components/organizations/organization-menu";
import { formatBytes } from "#app/lib/format";

function statusOf(organization: AdminOrganization) {
  if (organization.deletedAt) return "Deleted";
  return organization.suspended ? "Suspended" : "Active";
}

function counted(count: number, one: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : `${one}s`}`;
}

function columns(actions: OrganizationActions): readonly Column<AdminOrganization>[] {
  return [
    {
      key: "organization",
      header: "Organization",
      className: "whitespace-normal",
      cell: (organization) => (
        <div className="flex min-w-0 flex-col">
          <span className="text-foreground font-medium wrap-anywhere">{organization.name}</span>
          <span className="text-muted-foreground wrap-anywhere">
            {organization.slug}
            {organization.parent ? ` · in ${organization.parent.name}` : ""}
          </span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "xl:w-36",
      cell: (organization) => <StatusBadge status={statusOf(organization)} quiet />,
    },
    {
      key: "members",
      header: "Members",
      className: "text-right max-lg:hidden xl:w-28",
      cell: (organization) => organization.memberCount.toLocaleString("en-US"),
    },
    {
      key: "videos",
      header: "Videos",
      className: "text-right max-lg:hidden xl:w-28",
      cell: (organization) => organization.videoCount.toLocaleString("en-US"),
    },
    {
      key: "storage",
      header: "Storage",
      className: "text-right xl:w-28",
      cell: (organization) => formatBytes(organization.storageBytes),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "w-12 text-right",
      cell: (organization) => <OrganizationMenu organization={organization} {...actions} />,
    },
  ];
}

export function OrganizationTable({
  organizations,
  loading,
  ...actions
}: OrganizationActions & { organizations: readonly AdminOrganization[]; loading?: number }) {
  return (
    <DataTable
      label="Organizations"
      columns={columns(actions)}
      rows={organizations}
      rowKey={(organization) => organization.id}
      loading={loading}
      phone={(organization) => (
        <ListRow
          key={organization.id}
          title={organization.name}
          description={`${counted(organization.memberCount, "member")} · ${counted(organization.videoCount, "video")} · ${formatBytes(organization.storageBytes)}`}
          end={
            <>
              {statusOf(organization) === "Active" ? null : <StatusBadge status={statusOf(organization)} />}
              <OrganizationMenu organization={organization} {...actions} />
            </>
          }
        />
      )}
    />
  );
}
