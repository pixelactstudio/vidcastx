import { Button } from "@vidcastx/ui/components/button";

import type { Column } from "#app/components/data-table";
import type { ChildOrganization } from "#app/features/organizations/api/sub-organizations";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { StatusBadge } from "#app/components/status-badge";
import { ChildOrganizationMenu } from "#app/features/organizations/components/child-organization-menu";
import { formatBytes } from "#app/lib/format";

export interface ChildListActions {
  onOpen: (child: ChildOrganization) => void;
  onRename: (child: ChildOrganization) => void;
  onDelete: (child: ChildOrganization) => void;
}

function actionsFor(child: ChildOrganization, { onOpen, onRename, onDelete }: ChildListActions) {
  return {
    name: child.name,
    onOpen: () => {
      onOpen(child);
    },
    onRename: () => {
      onRename(child);
    },
    onDelete: () => {
      onDelete(child);
    },
  };
}

function counted(count: number, one: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : `${one}s`}`;
}

function columns(actions: ChildListActions): readonly Column<ChildOrganization>[] {
  return [
    {
      key: "organization",
      header: "Organization",
      className: "whitespace-normal",
      cell: (child) => (
        <div className="flex min-w-0 flex-col">
          <span className="text-foreground font-medium wrap-anywhere">{child.name}</span>
          <span className="text-muted-foreground wrap-anywhere">{child.slug}</span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "xl:w-36",
      cell: (child) => <StatusBadge status={child.suspended ? "Suspended" : "Active"} quiet />,
    },
    {
      key: "members",
      header: "Members",
      className: "text-right xl:w-28",
      cell: (child) => child.memberCount.toLocaleString("en-US"),
    },
    {
      key: "videos",
      header: "Videos",
      className: "text-right xl:w-28",
      cell: (child) => child.videoCount.toLocaleString("en-US"),
    },
    {
      key: "storage",
      header: "Storage",
      className: "w-28 text-right max-xl:hidden",
      cell: (child) => (child.storageBytes === null ? "—" : formatBytes(child.storageBytes)),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "w-32 text-right",
      cell: (child) => {
        const { onOpen, ...rest } = actionsFor(child, actions);
        return (
          <div className="flex items-center justify-end gap-4">
            <Button variant="outline" size="sm" onClick={onOpen}>
              Open
            </Button>
            <ChildOrganizationMenu onOpen={onOpen} {...rest} />
          </div>
        );
      },
    },
  ];
}

/** The child organizations as a table; on a phone, a list with everything in the menu. */
export function ChildOrganizationList({
  items,
  loading,
  ...actions
}: ChildListActions & { items: readonly ChildOrganization[]; loading?: number }) {
  return (
    <DataTable
      label="Child organizations"
      columns={columns(actions)}
      rows={items}
      rowKey={(child) => child.id}
      loading={loading}
      phone={(child) => (
        <ListRow
          key={child.id}
          title={child.name}
          description={`${counted(child.memberCount, "member")} · ${counted(child.videoCount, "video")}`}
          end={
            <>
              {child.suspended ? <StatusBadge status="Suspended" /> : null}
              <ChildOrganizationMenu {...actionsFor(child, actions)} withOpen />
            </>
          }
        />
      )}
    />
  );
}
