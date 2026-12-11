import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { formatCount, formatDay, formatWatchTime } from "#app/features/analytics/utils/analytics-format";

/**
 * Views per day as bars, oldest on the left. Each bar names its day and
 * numbers for screen readers and on hover.
 */
export function DailyChart({ daily }: { daily: AnalyticsReport["daily"] }) {
  const peak = Math.max(1, ...daily.map((day) => day.views));
  const first = daily[0];
  const last = daily.at(-1);
  return (
    <figure className="flex flex-col gap-2">
      <ol aria-label="Views per day" className="flex h-32 items-end gap-px">
        {daily.map((day) => {
          const label = `${formatDay(day.day)}: ${formatCount(day.views)} views, ${formatWatchTime(day.watchSeconds)} watched`;
          return (
            <li key={day.day} title={label} className="flex h-full min-w-0 flex-1 items-end">
              <span className="sr-only">{label}</span>
              <span
                aria-hidden
                className="bg-primary/80 hover:bg-primary w-full rounded-t-sm"
                style={{ height: `${String(Math.max(day.views > 0 ? 3 : 0, (day.views / peak) * 100))}%` }}
              />
            </li>
          );
        })}
      </ol>
      {first && last ? (
        <figcaption className="text-muted-foreground flex justify-between text-xs">
          <span>{formatDay(first.day)}</span>
          <span>Views per day (UTC)</span>
          <span>{formatDay(last.day)}</span>
        </figcaption>
      ) : null}
    </figure>
  );
}
