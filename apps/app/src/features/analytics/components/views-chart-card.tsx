import type { ReactNode } from "react";

import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { AreaChart } from "#app/components/area-chart";
import { dayKey, formatCount, formatDay, formatWeekday } from "#app/features/analytics/utils/analytics-format";
import { chartTicks, spread } from "#app/lib/chart-scale";
import { formatCompact } from "#app/lib/format";

const AXIS_LABELS = 5;

/** Views day by day, with the notes people left on them. */
export function ViewsChartCard({
  report,
  description,
  action,
}: {
  report: Pick<AnalyticsReport, "daily" | "annotations">;
  description: string;
  action?: ReactNode;
}) {
  const points = report.daily.map((day) => {
    const key = dayKey(day.day);
    const labels = report.annotations.filter((note) => dayKey(note.day) === key).map((note) => note.label);
    return {
      key,
      value: day.views,
      title: formatWeekday(day.day),
      text: `${formatCount(day.views)} ${day.views === 1 ? "view" : "views"}`,
      note: labels.length > 0 ? labels.join(" · ") : null,
      marked: labels.length > 0,
    };
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Views</CardTitle>
        <CardDescription>{description}</CardDescription>
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent>
        <AreaChart
          label="Views per day"
          points={points}
          ticks={chartTicks(Math.max(0, ...points.map((point) => point.value)))}
          formatTick={formatCompact}
          axis={spread(
            report.daily.map((day) => formatDay(day.day)),
            AXIS_LABELS,
          )}
        />
      </CardContent>
    </Card>
  );
}
