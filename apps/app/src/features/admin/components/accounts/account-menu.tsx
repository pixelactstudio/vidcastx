import { DotsVertical, RefreshCcw01, SlashCircle01, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { AdminUser } from "#app/features/admin/api/admin-api";

export interface AccountActions {
  onSuspend: (user: AdminUser) => void;
  onRestore: (user: AdminUser) => void;
  onDelete: (user: AdminUser) => void;
}

/** What can be done with an account; a deleted one is left alone. */
export function AccountMenu({ user, onSuspend, onRestore, onDelete }: AccountActions & { user: AdminUser }) {
  if (user.deletedAt) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.name}`} />}>
        <DotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {user.banned ? (
          <DropdownMenuItem
            onClick={() => {
              onRestore(user);
            }}
          >
            <RefreshCcw01 />
            Restore
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onClick={() => {
              onSuspend(user);
            }}
          >
            <SlashCircle01 />
            Suspend
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            onDelete(user);
          }}
        >
          <Trash01 />
          Delete account
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
