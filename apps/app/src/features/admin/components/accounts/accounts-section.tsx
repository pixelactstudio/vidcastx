import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { PendingAction } from "#app/features/admin/components/shared/admin-confirm";
import {
  adminUsersQueryOptions,
  useDeleteUser,
  useSuspendUser,
  useUnsuspendUser,
} from "#app/features/admin/api/admin-api";
import { AccountTable } from "#app/features/admin/components/accounts/account-table";
import { AdminConfirm } from "#app/features/admin/components/shared/admin-confirm";
import { AdminList } from "#app/features/admin/components/shared/admin-list";
import { useAdminPaging } from "#app/features/admin/hooks/use-admin-paging";

/** Every account of the server: find one, suspend, restore or delete it. */
export function AccountsSection() {
  const paging = useAdminPaging();
  const users = useQuery({
    ...adminUsersQueryOptions({ search: paging.searched, offset: paging.offset }),
    placeholderData: keepPreviousData,
  });
  const suspend = useSuspendUser();
  const unsuspend = useUnsuspendUser();
  const remove = useDeleteUser();
  const [pending, setPending] = useState<PendingAction | null>(null);

  return (
    <AdminList
      one="account"
      many="accounts"
      paging={paging}
      total={users.data?.total}
      error={users.error}
      onRetry={() => {
        void users.refetch();
      }}
      hint="The search looks at names and email addresses."
      kept="Nobody was signed out."
      none={{ title: "No accounts yet", description: "Accounts appear here as people sign up." }}
    >
      <AccountTable
        users={users.data?.users ?? []}
        loading={users.data ? undefined : 8}
        onSuspend={(user) => {
          setPending({
            title: `Suspend ${user.name}?`,
            description: `${user.email} is signed out everywhere and cannot sign in until you restore the account.`,
            confirmLabel: "Suspend account",
            refused: "Not suspended",
            run: () => suspend.mutateAsync(user.id),
          });
        }}
        onRestore={(user) => {
          unsuspend.mutate(user.id);
        }}
        onDelete={(user) => {
          setPending({
            title: `Delete the account of ${user.name}?`,
            description: `${user.email} is signed out at once, and the account is removed after 30 days. Organizations that this person alone owns must get another owner first.`,
            confirmLabel: "Delete account",
            refused: "Not deleted",
            run: () => remove.mutateAsync(user.id),
          });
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
