import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { AreaChart } from "#app/components/area-chart";
import { ChartCard } from "#app/components/chart-card";
import { AnnotationsButton } from "#app/features/analytics/components/annotations-button";
import {
  dayKey,
  formatBig,
  formatDay,
  formatMonth,
  formatPlayed,
  formatWeekdayShort,
} from "#app/features/analytics/utils/analytics-format";
import { viewsSeries } from "#app/features/analytics/utils/views-series";
import { chartTicks, spread } from "#app/lib/chart-scale";

/** A period longer than this is drawn week by week. */
const DAYS_BY_DAY = 90;
const AXIS_LABELS = 5;

/** Only the baseline of an empty chart is numbered. */
const zeroOnly = (value: number) => (value === 0 ? "0" : "");

/** Views day by day, or week by week for a long period, with the notes people left on the days. */
export function OrganizationViewsCard({ report, canAnnotate }: { report: AnalyticsReport; canAnnotate: boolean }) {
  const weekly = report.days > DAYS_BY_DAY;
  const series = viewsSeries(report, weekly);
  const points = series.map((point) => ({
    key: point.key,
    value: point.views,
    title: point.title,
    text: `${formatBig(point.views)} ${point.views === 1 ? "view" : "views"} · ${formatPlayed(point.watchSeconds)}`,
    note: point.notes.length > 0 ? point.notes.join(" · ") : null,
    marked: point.notes.length > 0,
  }));
  const keys = series.map((point) => point.key);
  const axis = weekly
    ? spread(
        keys.map((key) => formatMonth(key)),
        AXIS_LABELS,
      )
    : keys.length <= 7
      ? keys.map((key) => formatWeekdayShort(key))
      : spread(
          keys.map((key) => formatDay(key)),
          AXIS_LABELS,
        );
  const last = report.daily.at(-1);
  const title = weekly ? "Views per week" : "Views per day";

  return (
    <ChartCard
      title={title}
      actions={
        canAnnotate && last ? (
          // The button is taller than the title's line; the card keeps the height of one without it.
          <div className="-my-2">
            <AnnotationsButton annotations={report.annotations} today={dayKey(last.day)} />
          </div>
        ) : null
      }
    >
      {report.daily.some((day) => day.views > 0) ? (
        <AreaChart
          label={title}
          points={points}
          ticks={chartTicks(Math.max(0, ...points.map((point) => point.value)))}
          formatTick={(value) => formatBig(value, 10_000)}
          axis={axis}
        />
      ) : (
        // The empty plot keeps its lines and dates, with the words across them.
        <div className="relative">
          <AreaChart label={title} points={[]} ticks={[0, 1, 2, 3, 4]} formatTick={zeroOnly} axis={axis} />
          <p className="text-muted-foreground absolute inset-x-0 top-24 flex justify-center text-sm">
            <span className="bg-background px-3">No views in these {report.days} days</span>
          </p>
        </div>
      )}
    </ChartCard>
  );
}
