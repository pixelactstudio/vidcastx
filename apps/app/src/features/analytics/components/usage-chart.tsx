import type { OrganizationUsage } from "#app/features/analytics/api/usage";
import type { UsageMetric } from "#app/features/analytics/utils/usage-chart-data";
import { AreaChart } from "#app/components/area-chart";
import { ChartCard } from "#app/components/chart-card";
import { formatDay } from "#app/features/analytics/utils/analytics-format";
import { isoDay, usageChartTitle, usageSeries } from "#app/features/analytics/utils/usage-chart-data";
import { chartTicks, spread } from "#app/lib/chart-scale";

function formatTick(value: number): string {
  return value >= 10_000 ? `${(value / 1000).toLocaleString("en-US")}K` : value.toLocaleString("en-US");
}

/** One measure as bars per day, or as a line per week over a long period. */
export function UsageChart({ daily, metric }: { daily: OrganizationUsage["daily"]; metric: UsageMetric }) {
  const { points, unit, step } = usageSeries(daily, metric);
  const title = usageChartTitle(metric, unit, step);
  const dates = points.map((point) => formatDay(point.day));
  const today = isoDay(new Date());

  return (
    <ChartCard title={title}>
      <AreaChart
        label={title}
        kind={step === "day" ? "bars" : "line"}
        ticks={chartTicks(Math.max(0, ...points.map((point) => point.value)))}
        formatTick={formatTick}
        axis={step === "day" && dates.length <= 10 ? dates : spread(dates, 5)}
        points={points.map((point) => ({
          key: point.day,
          value: point.value,
          title: step === "week" ? `Week from ${formatDay(point.day)}` : formatDay(point.day),
          text: point.text,
          note: point.day === today ? "Today, so far" : null,
        }))}
      />
    </ChartCard>
  );
}
