import type { ReactNode } from "react";
import { DotsVertical } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@vidcastx/ui/components/dropdown-menu";

/**
 * A row's "⋮" menu. On a phone it is a sheet, which names what it acts on at the top, since the row is out of
 * sight behind it.
 */
export function RowMenu({
  label,
  heading,
  detail,
  variant = "ghost",
  children,
}: {
  /** Names the button. */
  label: string;
  /** The sheet's title and second line on a phone. */
  heading?: ReactNode;
  detail?: ReactNode;
  /** `outline` in a page head, beside other buttons. */
  variant?: "ghost" | "outline";
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant={variant} size={variant === "outline" ? "icon" : "icon-sm"} aria-label={label} />}
      >
        <DotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-50">
        {heading ? (
          <div className="flex flex-col gap-1 px-2 pt-2 pb-2 md:hidden">
            <p className="text-foreground text-lg font-semibold wrap-anywhere">{heading}</p>
            {detail ? <p className="text-muted-foreground text-sm wrap-anywhere">{detail}</p> : null}
          </div>
        ) : null}
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
