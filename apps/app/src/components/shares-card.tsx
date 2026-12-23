import { cn } from "@vidcastx/ui/lib/utils";

export interface Share {
  label: string;
  /** The number, written out. */
  value: string;
  /** From 0 to 1 of the total. */
  share: number;
}

/** A total split into parts: each with its number, percentage and a grey bar. */
export function SharesCard({
  title,
  shares,
  className,
}: {
  title: string;
  shares: readonly Share[];
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn("border-border flex min-w-0 flex-col gap-2 rounded-xl border px-5 pt-5 pb-3", className)}
    >
      <h3 className="text-secondary-foreground text-sm font-medium">{title}</h3>
      {shares.length === 0 ? (
        <p className="text-muted-foreground flex h-30 items-center justify-center text-sm">Nothing yet</p>
      ) : (
        <ul className="flex flex-col">
          {shares.map((item) => (
            <li key={item.label} className="flex flex-col gap-1.5 py-2">
              <span className="flex items-baseline gap-3 text-sm">
                <span className="text-muted-foreground min-w-0 flex-1 truncate">{item.label}</span>
                <span className="text-foreground font-medium tabular-nums">{item.value}</span>
                <span className="text-muted-foreground w-10 text-right tabular-nums">
                  {Math.round(item.share * 100)}%
                </span>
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
    </section>
  );
}
