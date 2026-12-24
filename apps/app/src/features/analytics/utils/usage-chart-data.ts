import type { OrganizationUsage } from "#app/features/analytics/api/usage";

export const USAGE_METRICS = {
  played: { label: "Played", what: "played" },
  transcoded: { label: "Transcoded", what: "transcoded" },
  storage: { label: "Storage", what: "stored" },
  views: { label: "Views", what: "views" },
} as const;

export type UsageMetric = keyof typeof USAGE_METRICS;

type Day = OrganizationUsage["daily"][number];

const RAW: Record<UsageMetric, (day: Day) => number> = {
  played: (day) => day.deliveredSeconds,
  transcoded: (day) => day.encodedSeconds,
  storage: (day) => day.storageBytes ?? 0,
  views: (day) => day.views,
};

/** A month and less reads by day; anything longer by week. */
const MOST_DAYS = 31;

/** The day as `YYYY-MM-DD`: Eden hands a day over as a Date at UTC midnight, whatever its type says. */
export function isoDay(day: string | Date): string {
  return new Date(day).toISOString().slice(0, 10);
}

/** The largest unit the peak reaches, so the scale reads in small numbers. */
function unitFor(metric: UsageMetric, peak: number): { name: string; size: number } {
  if (metric === "views") return { name: "views", size: 1 };
  if (metric === "storage") {
    return peak >= 1024 ** 3 ? { name: "GB", size: 1024 ** 3 } : { name: "MB", size: 1024 ** 2 };
  }
  return peak >= 2 * 3600 ? { name: "hours", size: 3600 } : { name: "minutes", size: 60 };
}

/** Seven days as one: what was used adds up, storage is the most it was. */
function byWeek(daily: readonly Day[]): Day[] {
  return Array.from({ length: Math.ceil(daily.length / 7) }, (_, week) => daily.slice(week * 7, week * 7 + 7)).flatMap(
    (days) => {
      const [first] = days;
      if (!first) return [];
      const measured = days.flatMap((day) => (day.storageBytes === null ? [] : [day.storageBytes]));
      const sum = (read: (day: Day) => number) => days.reduce((total, day) => total + read(day), 0);
      return [
        {
          day: first.day,
          storageBytes: measured.length === 0 ? null : Math.max(...measured),
          encodedSeconds: sum((day) => day.encodedSeconds),
          deliveredSeconds: sum((day) => day.deliveredSeconds),
          views: sum((day) => day.views),
        },
      ];
    },
  );
}

/** One measure of each day, or of each week over a long period, in one unit. */
export function usageSeries(daily: readonly Day[], metric: UsageMetric) {
  const step = daily.length > MOST_DAYS ? "week" : "day";
  const rows = step === "week" ? byWeek(daily) : daily;
  const read = RAW[metric];
  const unit = unitFor(metric, Math.max(0, ...rows.map((row) => read(row))));
  const points = rows.map((row) => {
    const value = read(row) / unit.size;
    const text = value.toLocaleString("en-US", { maximumFractionDigits: 1 });
    return { day: isoDay(row.day), value, text: `${text} ${unit.name}` };
  });
  return { points, unit: unit.name, step };
}

/** `Hours played per day`: the chart's name. */
export function usageChartTitle(metric: UsageMetric, unit: string, step: string): string {
  if (metric === "views") return `Views per ${step}`;
  return `${unit.charAt(0).toUpperCase()}${unit.slice(1)} ${USAGE_METRICS[metric].what} per ${step}`;
}
