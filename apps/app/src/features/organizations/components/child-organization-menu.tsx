import { ArrowUpRight, DotsVertical, Edit02, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

export interface ChildActions {
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
}

/** What can be done with a child organization. On a phone the row has no Open button, so the menu has it. */
export function ChildOrganizationMenu({
  name,
  withOpen = false,
  onOpen,
  onRename,
  onDelete,
}: ChildActions & { name: string; withOpen?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${name}`} />}>
        <DotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {withOpen ? (
          <DropdownMenuItem onClick={onOpen}>
            <ArrowUpRight />
            Open
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={onRename}>
          <Edit02 />
          Rename
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          <Trash01 />
          Delete organization
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
