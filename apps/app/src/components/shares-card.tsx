import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

export interface Share {
  label: string;
  /** The number, written out. */
  value: string;
  /** The number where the screen is a phone's, when it is written shorter there. */
  phoneValue?: string;
  /** A second number for the same part; a phone leaves it out. */
  second?: string;
  /** From 0 to 1 of the total. */
  share: number;
}

/** A part too small to round to 1% is still not nothing. */
function percent(share: number): string {
  return share > 0 && share < 0.005 ? "<1%" : `${String(Math.round(share * 100))}%`;
}

/** A total split into parts: each with its number, percentage and a grey bar. */
export function SharesCard({
  title,
  shares,
  heads,
  empty = "Nothing yet",
  footer,
  className,
}: {
  title: string;
  shares: readonly Share[];
  /** Names over the numbers, from a tablet up. */
  heads?: { value: string; second?: string };
  empty?: string;
  /** Under the parts, e.g. the button that shows the rest. */
  footer?: ReactNode;
  className?: string;
}) {
  const valueWidth = heads ? "w-16 text-right max-md:w-auto" : undefined;
  return (
    <section
      aria-label={title}
      className={cn("border-border flex min-w-0 flex-col gap-2 rounded-xl border px-5 pt-5 pb-3", className)}
    >
      <div className="flex items-baseline gap-3">
        <h3 className="text-secondary-foreground min-w-0 flex-1 text-sm font-medium">{title}</h3>
        {heads && shares.length > 0 ? (
          <div className="text-muted-foreground flex gap-3 text-xs max-md:hidden">
            <span className="w-16 text-right">{heads.value}</span>
            {heads.second ? <span className="w-28 text-right">{heads.second}</span> : null}
            <span className="w-10 text-right">Share</span>
          </div>
        ) : null}
      </div>
      {shares.length === 0 ? (
        <p className="text-muted-foreground flex h-30 items-center justify-center text-sm">{empty}</p>
      ) : (
        <ul className="flex flex-col">
          {shares.map((item) => (
            <li key={item.label} className="flex flex-col gap-1.5 py-2">
              <span className="flex items-baseline gap-3 text-sm">
                <span className="text-muted-foreground min-w-0 flex-1 truncate">{item.label}</span>
                <span className={cn("text-foreground font-medium tabular-nums", valueWidth)}>
                  <span className={cn(item.phoneValue && "max-md:hidden")}>{item.value}</span>
                  {item.phoneValue ? <span className="md:hidden">{item.phoneValue}</span> : null}
                </span>
                {item.second === undefined ? null : (
                  <span className="text-muted-foreground w-28 text-right tabular-nums max-md:hidden">
                    {item.second}
                  </span>
                )}
                <span className="text-muted-foreground w-10 text-right tabular-nums">{percent(item.share)}</span>
              </span>
              <span aria-hidden className="bg-muted h-1 overflow-hidden rounded-full">
                <span
                  className="bg-icon block h-full rounded-full"
                  style={{ width: `${String(Math.min(100, item.share * 100))}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      {footer ? <div className="pt-2 pb-2">{footer}</div> : null}
    </section>
  );
}
