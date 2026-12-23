import type { Icon } from "@vidcastx/ui/lib/icon";

import { cn } from "@vidcastx/ui/lib/utils";

/** An icon on a square ground, the lead of a list row or card: 40px, or 32px (`small`). */
export function IconTile({
  icon: TileIcon,
  small = false,
  className,
}: {
  icon: Icon;
  small?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "text-muted-foreground flex shrink-0 items-center justify-center rounded-md",
        small ? "bg-secondary size-8" : "bg-muted size-10",
        className,
      )}
    >
      <TileIcon className={small ? "size-4" : "size-5"} />
    </span>
  );
}
