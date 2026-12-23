import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { formatCount, formatRate, formatWatchTime } from "#app/features/analytics/utils/analytics-format";

/** The four numbers at the top of a report: views, viewers, watch time and completion. */
export function AnalyticsSummary({ totals }: { totals: AnalyticsReport["totals"] }) {
  const tiles = [
    { label: "Views", value: formatCount(totals.views) },
    { label: "Unique viewers", value: formatCount(totals.uniqueViewers), hint: "Counted once a day" },
    { label: "Watch time", value: formatWatchTime(totals.watchSeconds) },
    {
      label: "Completion",
      value: formatRate(totals.completionRate),
      hint: `${formatCount(totals.completions)} to the end`,
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="bg-secondary rounded-lg border p-3">
          <dt className="text-muted-foreground text-sm">{tile.label}</dt>
          <dd className="text-xl font-semibold tabular-nums">{tile.value}</dd>
          {tile.hint ? <dd className="text-muted-foreground text-sm">{tile.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
