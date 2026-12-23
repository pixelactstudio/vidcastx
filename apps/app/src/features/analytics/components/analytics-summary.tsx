import { TrendDown01, TrendUp01 } from "@untitledui/icons";

import { Card } from "@vidcastx/ui/components/card";
import { cn } from "@vidcastx/ui/lib/utils";

import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import {
  formatChange,
  formatCount,
  formatRate,
  formatRateChange,
  formatWatchTime,
} from "#app/features/analytics/utils/analytics-format";

export function Change({ change }: { change: string | null }) {
  if (change === null || change === "0%") return null;
  const down = change.startsWith("-");
  const Icon = down ? TrendDown01 : TrendUp01;
  return (
    <span className={cn("flex items-center gap-1 text-sm font-medium", down ? "text-destructive" : "text-success")}>
      <Icon aria-hidden className="size-4" />
      {change}
    </span>
  );
}

/** The four numbers at the top of a report, each against the period before when there was one. */
export function AnalyticsSummary({ report }: { report: Pick<AnalyticsReport, "days" | "totals" | "previousTotals"> }) {
  const { totals, previousTotals: previous, days } = report;
  const compared = previous ? `vs. previous ${String(days)} days` : "Since the first view";
  const tiles = [
    {
      label: "Views",
      value: formatCount(totals.views),
      change: previous && formatChange(totals.views, previous.views),
      hint: compared,
    },
    {
      label: "Unique viewers",
      value: formatCount(totals.uniqueViewers),
      change: previous && formatChange(totals.uniqueViewers, previous.uniqueViewers),
      hint: "Counted once a day per video",
    },
    {
      label: "Watch time",
      value: formatWatchTime(totals.watchSeconds),
      change: previous && formatChange(totals.watchSeconds, previous.watchSeconds),
      hint: compared,
    },
    {
      label: "Completion",
      value: formatRate(totals.completionRate),
      change: previous && previous.views > 0 ? formatRateChange(totals.completionRate, previous.completionRate) : null,
      hint: `${formatCount(totals.completions)} played to the end`,
    },
  ];
  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((tile) => (
        <Card key={tile.label} className="gap-2 px-5">
          <dt className="text-muted-foreground text-sm font-medium">{tile.label}</dt>
          <dd className="flex flex-wrap items-center gap-x-3">
            <span className="text-3xl font-semibold tracking-[-0.02em] tabular-nums">{tile.value}</span>
            <Change change={tile.change} />
          </dd>
          <dd className="text-muted-foreground text-xs">{tile.hint}</dd>
        </Card>
      ))}
    </dl>
  );
}
