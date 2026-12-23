import type { ReactNode } from "react";
import { useId } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

interface SectionHeadingProps {
  title: ReactNode;
  /** How many, beside the title. */
  count?: number;
  description?: ReactNode;
  actions?: ReactNode;
  /** Names the heading, for `aria-labelledby`. */
  id?: string;
  className?: string;
}

export function SectionHeading({ title, count, description, actions, id, className }: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2",
        actions ? "min-h-9" : undefined,
        className,
      )}
    >
      {/* On a phone the count stands at the far end of the heading's line. */}
      <div className={cn("flex min-w-0 flex-col gap-0.5", count !== undefined && "max-md:grow")}>
        <h2
          id={id}
          className="text-foreground flex items-baseline gap-2 text-base font-semibold max-md:justify-between"
        >
          {title}
          {count === undefined ? null : (
            <span className="text-muted-foreground font-normal tabular-nums">{count.toLocaleString("en-US")}</span>
          )}
        </h2>
        {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** A titled part of a page: the heading, then 16px, then its content. */
export function Section({
  children,
  className,
  ...heading
}: Omit<SectionHeadingProps, "id"> & { children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-4", className)}>
      <SectionHeading {...heading} id={id} />
      {children}
    </section>
  );
}
