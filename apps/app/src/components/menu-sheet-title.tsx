import type { ReactNode } from "react";

/** What a phone's sheet menu is about: the row it was opened from. */
export function MenuSheetTitle({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 px-3 pt-1 pb-3 md:hidden">
      <p className="text-foreground truncate text-lg font-semibold">{title}</p>
      {description ? <p className="text-muted-foreground text-xs">{description}</p> : null}
    </div>
  );
}
