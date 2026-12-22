import { cn } from "@vidcastx/ui/lib/utils";

/** How much of a limit is used: a grey bar that turns amber near it and red at it. Without a limit, no bar. */
export function UsageBar({
  label,
  value,
  used,
  className,
}: {
  label: string;
  /** Written out, e.g. "42 GB of 50 GB". */
  value: string;
  /** From 0 to 1 of the limit; `null` when there is none. */
  used: number | null;
  className?: string;
}) {
  const reached = used !== null && used >= 1;
  const near = used !== null && used >= 0.8 && !reached;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-foreground font-medium">{label}</span>
        <span
          className={cn(
            "tabular-nums",
            reached ? "text-destructive" : near ? "text-warning" : "text-muted-foreground",
          )}
        >
          {value}
        </span>
      </div>
      {used === null ? null : (
        <div
          role="meter"
          aria-label={label}
          aria-valuetext={value}
          aria-valuenow={Math.round(Math.min(1, used) * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="bg-muted h-1.5 overflow-hidden rounded-full"
        >
          <div
            className={cn("h-full rounded-full", reached ? "bg-destructive-solid" : near ? "bg-warning" : "bg-icon")}
            style={{ width: `${String(Math.min(100, used * 100))}%` }}
          />
        </div>
      )}
    </div>
  );
}
