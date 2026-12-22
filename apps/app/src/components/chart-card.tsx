import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

/** A chart with its name, its total and how it changed above it. */
export function ChartCard({
  title,
  figure,
  change,
  actions,
  children,
  empty,
  className,
}: {
  title: string;
  figure?: ReactNode;
  change?: ReactNode;
  /** Beside the title, e.g. a segmented control. */
  actions?: ReactNode;
  /** The chart, e.g. an `AreaChart`. */
  children: ReactNode;
  /** Words to show instead of the chart when there is nothing to draw. */
  empty?: string;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn("border-border flex min-w-0 flex-col gap-5 rounded-xl border p-5", className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="text-secondary-foreground text-sm font-medium">{title}</h3>
          {figure === undefined ? null : (
            <p className="flex items-baseline gap-2">
              <span className="text-foreground text-2xl font-semibold tabular-nums">{figure}</span>
              {change ? <span className="text-muted-foreground text-sm">{change}</span> : null}
            </p>
          )}
        </div>
        {actions}
      </div>
      {empty ? (
        <p className="text-muted-foreground flex h-52 items-center justify-center text-sm">{empty}</p>
      ) : (
        children
      )}
    </section>
  );
}
