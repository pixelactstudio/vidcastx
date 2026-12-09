import { Fragment } from "react";
import { ChevronDown, Plus } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { CreateActions } from "#app/features/shell/context/create-actions-context";
import { CREATE_ITEMS } from "#app/features/shell/constants/create-items";

/** Where media starts after these entries; a separator sets the containers apart. */
const MEDIA_ITEMS = 2;

/** The top bar's "New" button: upload, import, a folder or a live stream. */
export function NewMenu({ actions }: { actions: CreateActions }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" />}>
        <Plus />
        New
        <ChevronDown className="opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Create</DropdownMenuLabel>
          {CREATE_ITEMS.map((item, index) => (
            <Fragment key={item.label}>
              {index === MEDIA_ITEMS ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                className="items-start py-2"
                onClick={() => {
                  item.run(actions);
                }}
              >
                <item.icon className="mt-0.5" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{item.label}</span>
                  <span className="text-muted-foreground text-[11px]">{item.description}</span>
                </span>
              </DropdownMenuItem>
            </Fragment>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
