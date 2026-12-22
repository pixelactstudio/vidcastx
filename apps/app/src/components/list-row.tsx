import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

interface ListRowProps {
  /** A thumbnail, an icon tile or an avatar. */
  lead?: ReactNode;
  title: ReactNode;
  badges?: ReactNode;
  /** The grey line under the title. */
  description?: ReactNode;
  /** A third line, e.g. an error. */
  note?: ReactNode;
  /** Buttons, a menu or a status at the right. */
  end?: ReactNode;
  /** Where the row draws its hairline: below (the default), above and below (`first`), nowhere. */
  edges?: "line" | "first" | "none";
  className?: string;
}

/** One thing in a list, also a table's row on a phone. Put it in a `ul`. */
export function ListRow({ lead, title, badges, description, note, end, edges = "line", className }: ListRowProps) {
  return (
    <li
      className={cn(
        "border-border flex min-w-0 items-center gap-3 py-3",
        edges !== "none" && "border-b last:border-b-0",
        edges === "first" && "first:border-t",
        className,
      )}
    >
      {lead}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          <p className="text-foreground truncate text-sm font-medium">{title}</p>
          {badges}
        </div>
        {description ? <div className="text-muted-foreground truncate text-sm">{description}</div> : null}
        {note ? <div className="text-muted-foreground text-xs">{note}</div> : null}
      </div>
      {end ? <div className="flex shrink-0 items-center gap-3">{end}</div> : null}
    </li>
  );
}
