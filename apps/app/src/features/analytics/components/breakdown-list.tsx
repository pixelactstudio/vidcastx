import { formatCount, formatWatchTime } from "#app/features/analytics/utils/analytics-format";

interface BreakdownRow {
  label: string;
  views: number;
  watchSeconds: number;
}

/** Shares of views, largest first, each with a bar. */
export function BreakdownList({ title, rows, empty }: { title: string; rows: BreakdownRow[]; empty: string }) {
  const total = rows.reduce((sum, row) => sum + row.views, 0);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">{empty}</p>
      ) : (
        <ul aria-label={title} className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.label} className="flex flex-col gap-1">
              <div className="flex justify-between gap-2 text-sm">
                <span className="truncate">{row.label}</span>
                <span className="text-muted-foreground shrink-0 tabular-nums">
                  {formatCount(row.views)} views · {formatWatchTime(row.watchSeconds)}
                </span>
              </div>
              <div className="bg-muted h-1.5 rounded-full" aria-hidden>
                <div
                  className="bg-primary h-full rounded-full"
                  style={{ width: `${String(total > 0 ? (row.views / total) * 100 : 0)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
