import { DotsVertical, Folder, UserEdit, UserX01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import { MenuSheetTitle } from "#app/components/menu-sheet-title";

/** What can be done with one person. On a phone the role is changed from here too. */
export function MemberMenu({
  name,
  onChangeRole,
  onFolders,
  onRemove,
}: {
  name: string;
  /** Only in the phone list: the table changes the role in its own column. */
  onChangeRole?: () => void;
  /** Absent for owners and admins, who always see everything. */
  onFolders?: (() => void) | undefined;
  onRemove: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Actions for ${name}`} render={<Button variant="ghost" size="icon-sm" />}>
        <DotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <MenuSheetTitle title={name} />
        {onChangeRole ? (
          <DropdownMenuItem onClick={onChangeRole}>
            <UserEdit />
            Change role
          </DropdownMenuItem>
        ) : null}
        {onFolders ? (
          <DropdownMenuItem onClick={onFolders}>
            <Folder />
            Folder access
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem variant="destructive" onClick={onRemove}>
          <UserX01 />
          Remove from organization
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
