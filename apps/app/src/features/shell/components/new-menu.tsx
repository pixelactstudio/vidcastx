import type { ReactElement } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuItemText,
  DropdownMenuLabel,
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
        <DropdownMenuGroup>
          {/* The sheet on a phone has no button beside it to say what it is. */}
          <DropdownMenuLabel className="text-foreground text-lg font-semibold md:hidden">New</DropdownMenuLabel>
          {CREATE_ITEMS.map((item) => (
            <DropdownMenuItem
              key={item.label}
              onClick={() => {
                item.run(actions);
              }}
            >
              <item.icon />
              <DropdownMenuItemText
                title={item.label}
                description={
                  item.phoneDescription ? (
                    <>
                      <span className="max-md:hidden">{item.description}</span>
                      <span className="md:hidden">{item.phoneDescription}</span>
                    </>
                  ) : (
                    item.description
                  )
                }
              />
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
