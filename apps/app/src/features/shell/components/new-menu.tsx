import type { ReactElement } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemText,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { CreateActions } from "#app/features/shell/context/create-actions-context";
import { CREATE_ITEMS } from "#app/features/shell/constants/create-items";

/** The top bar's "New" menu: upload, import, a folder or a live stream. `trigger` is the button that opens it. */
export function NewMenu({ actions, trigger }: { actions: CreateActions; trigger: ReactElement }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align="end" className="md:w-75">
        {CREATE_ITEMS.map((item) => (
          <DropdownMenuItem
            key={item.label}
            onClick={() => {
              item.run(actions);
            }}
          >
            <item.icon />
            <DropdownMenuItemText title={item.label} description={item.description} />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
