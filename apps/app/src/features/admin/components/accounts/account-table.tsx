import { Avatar, AvatarFallback } from "@vidcastx/ui/components/avatar";

import type { Column } from "#app/components/data-table";
import type { AdminUser } from "#app/features/admin/api/admin-api";
import type { AccountActions } from "#app/features/admin/components/accounts/account-menu";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { LocalDate } from "#app/components/local-date";
import { StatusBadge } from "#app/components/status-badge";
import { AccountMenu } from "#app/features/admin/components/accounts/account-menu";
import { initialsOf } from "#app/lib/initials";

function statusOf(user: AdminUser) {
  if (user.deletedAt) return "Deleted";
  if (user.banned) return "Suspended";
  return user.emailVerified ? "Active" : "Unverified";
}

function Initials({ name }: { name: string }) {
  return (
    <Avatar aria-hidden>
      <AvatarFallback>{initialsOf(name)}</AvatarFallback>
    </Avatar>
  );
}

function nameOf(user: AdminUser): string {
  return user.instanceAdmin ? `${user.name} (administrator)` : user.name;
}

function columns(actions: AccountActions): readonly Column<AdminUser>[] {
  return [
    {
      key: "account",
      header: "Account",
      className: "whitespace-normal",
      cell: (user) => (
        <div className="flex min-w-0 items-center gap-3">
          <Initials name={user.name} />
          <div className="flex min-w-0 flex-col">
            <span className="text-foreground font-medium wrap-anywhere">{nameOf(user)}</span>
            <span className="text-muted-foreground wrap-anywhere">{user.email}</span>
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-36",
      cell: (user) => <StatusBadge status={statusOf(user)} quiet />,
    },
    {
      key: "organizations",
      header: "Organizations",
      className: "w-32 text-right max-lg:hidden",
      cell: (user) => user.organizationCount.toLocaleString("en-US"),
    },
    {
      key: "joined",
      header: "Joined",
      className: "w-32 max-lg:hidden",
      cell: (user) => <LocalDate value={user.createdAt} />,
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "w-12 text-right",
      cell: (user) => <AccountMenu user={user} {...actions} />,
    },
  ];
}

export function AccountTable({
  users,
  loading,
  ...actions
}: AccountActions & { users: readonly AdminUser[]; loading?: number }) {
  return (
    <DataTable
      label="Accounts"
      columns={columns(actions)}
      rows={users}
      rowKey={(user) => user.id}
      loading={loading}
      phone={(user) => (
        <ListRow
          key={user.id}
          lead={<Initials name={user.name} />}
          title={nameOf(user)}
          description={user.email}
          end={
            <>
              {statusOf(user) === "Active" ? null : <StatusBadge status={statusOf(user)} />}
              <AccountMenu user={user} {...actions} />
            </>
          }
        />
      )}
    />
  );
}
