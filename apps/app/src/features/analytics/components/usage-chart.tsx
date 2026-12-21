import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { cn } from "@vidcastx/ui/lib/utils";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { OrganizationUsage } from "#app/features/analytics/api/usage";
import type { UsageMetric } from "#app/features/analytics/utils/usage-chart-data";
import { formatDay } from "#app/features/analytics/utils/analytics-format";
import { USAGE_METRICS, usageSeries } from "#app/features/analytics/utils/usage-chart-data";
import { chartTicks, spread } from "#app/lib/chart-scale";

const OPTIONS = Object.entries(USAGE_METRICS).map(([value, metric]) => ({
  // Object.entries widens the keys of a constant record to string.
  value: value as UsageMetric,
  label: metric.label,
}));

/** One measure per day as bars, the unfinished day lighter. */
export function UsageChart({ daily, today }: { daily: OrganizationUsage["daily"]; today: string }) {
  const [metric, setMetric] = useState<UsageMetric>("played");
  const { title, description } = USAGE_METRICS[metric];
  const { points, unit } = usageSeries(daily, metric);
  const ticks = chartTicks(Math.max(0, ...points.map((point) => point.value)));
  const top = ticks.at(-1) ?? 1;
  const last = points.at(-1);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>{title}</CardTitle>
          <CardDescription>
            {description}, in {unit}
          </CardDescription>
        </div>
        <SegmentedControl aria-label="Measure" value={metric} onValueChange={setMetric} options={OPTIONS} size="sm" />
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <div className="flex gap-2">
          <div aria-hidden className="text-muted-foreground relative w-9 shrink-0 font-mono text-xs">
            {ticks.map((tick) => (
              <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${String(100 - (tick / top) * 100)}%` }}>
                {tick.toLocaleString("en-US")}
              </span>
            ))}
          </div>
          <div className="relative h-48 min-w-0 flex-1">
            {ticks.map((tick) => (
              <span
                key={tick}
                aria-hidden
                className="absolute inset-x-0 border-t"
                style={{ top: `${String(100 - (tick / top) * 100)}%` }}
              />
            ))}
            <ol aria-label={title} className="absolute inset-0 flex items-end gap-0.5">
              {points.map((point) => (
                <li key={point.day} title={point.label} className="flex h-full min-w-0 flex-1 items-end">
                  <span className="sr-only">{point.label}</span>
                  <span
                    aria-hidden
                    className={cn("bg-chart-1 w-full rounded-t-sm", point.day === today && "opacity-30")}
                    style={{ height: `${String((point.value / top) * 100)}%` }}
                  />
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div aria-hidden className="text-muted-foreground flex justify-between pl-11 text-xs">
          {spread(points, 5).map((point) => (
            <span key={point.day}>{formatDay(point.day)}</span>
          ))}
        </div>
        {last?.day === today ? (
          <p className="text-muted-foreground text-xs">{formatDay(today)} is today, so it is partial.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
