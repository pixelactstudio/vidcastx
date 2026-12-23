import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { dayKey, formatDay, formatWeekday } from "#app/features/analytics/utils/analytics-format";

/** One point of the views chart: a day, or a week of a long period. */
export interface ViewsPoint {
  key: string;
  /** `Fri, Dec 4`, or `Jul 15 to Jul 21`. */
  title: string;
  views: number;
  watchSeconds: number;
  /** The notes people left on its days. */
  notes: string[];
}

const WEEK = 7;

type Day = AnalyticsReport["daily"][number];

function point(days: readonly Day[], annotations: AnalyticsReport["annotations"]): ViewsPoint {
  const keys = days.map((day) => dayKey(day.day));
  const first = keys[0] ?? "";
  const last = keys.at(-1) ?? "";
  return {
    key: first,
    title: days.length === 1 ? formatWeekday(first) : `${formatDay(first)} to ${formatDay(last)}`,
    views: days.reduce((sum, day) => sum + day.views, 0),
    watchSeconds: days.reduce((sum, day) => sum + day.watchSeconds, 0),
    notes: annotations.filter((note) => keys.includes(dayKey(note.day))).map((note) => note.label),
  };
}

/**
 * The days of a report as they are drawn. By week, the weeks end with the last day, and days before the first
 * whole week are left out: a part of a week would read as a drop.
 */
export function viewsSeries(
  { daily, annotations }: Pick<AnalyticsReport, "daily" | "annotations">,
  weekly: boolean,
): ViewsPoint[] {
  if (!weekly) return daily.map((day) => point([day], annotations));
  const skipped = daily.length % WEEK;
  return Array.from({ length: Math.floor(daily.length / WEEK) }, (_, week) =>
    point(daily.slice(skipped + week * WEEK, skipped + (week + 1) * WEEK), annotations),
  );
}
