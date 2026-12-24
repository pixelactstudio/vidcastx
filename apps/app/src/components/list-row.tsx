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
  /** The title and the second line wrap instead of being cut off. */
  wrap?: boolean;
  /** Under the row, inside the same list item: e.g. what still has to be done. */
  below?: ReactNode;
  /** Where the row draws its hairline: below (the default), above and below (`first`), nowhere. */
  edges?: "line" | "first" | "none";
  className?: string;
}

/** One thing in a list, also a table's row on a phone. Put it in a `ul`. */
export function ListRow({
  lead,
  title,
  badges,
  description,
  note,
  end,
  wrap = false,
  below,
  edges = "line",
  className,
}: ListRowProps) {
  const row = (
    <>
      {lead}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          <p className={cn("text-foreground text-sm font-medium", wrap ? "wrap-anywhere" : "truncate")}>{title}</p>
          {badges}
        </div>
        {description ? (
          <div className={cn("text-muted-foreground text-sm", wrap ? "wrap-anywhere" : "truncate")}>{description}</div>
        ) : null}
        {note ? <div className="text-muted-foreground text-xs">{note}</div> : null}
      </div>
      {end ? <div className="flex shrink-0 items-center gap-3">{end}</div> : null}
    </>
  );
  return (
    <li
      className={cn(
        "border-border flex min-w-0 gap-3 py-3",
        below ? "flex-col" : "items-center",
        edges !== "none" && "border-b last:border-b-0",
        edges === "first" && "first:border-t",
        className,
      )}
    >
      {below ? (
        <>
          <div className="flex min-w-0 items-center gap-3">{row}</div>
          {below}
        </>
      ) : (
        row
      )}
    </li>
  );
}
