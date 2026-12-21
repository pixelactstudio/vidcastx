import type { OrganizationUsage } from "#app/features/analytics/api/usage";
import { formatDay } from "#app/features/analytics/utils/analytics-format";

export const USAGE_METRICS = {
  played: { label: "Played", title: "Played per day", description: "Time watched" },
  transcoded: { label: "Transcoded", title: "Transcoded per day", description: "Length of the sources" },
  storage: { label: "Storage", title: "Storage per day", description: "Each day's last measurement" },
} as const;

export type UsageMetric = keyof typeof USAGE_METRICS;

type Day = OrganizationUsage["daily"][number];

const RAW: Record<UsageMetric, (day: Day) => number> = {
  played: (day) => day.deliveredSeconds,
  transcoded: (day) => day.encodedSeconds,
  storage: (day) => day.storageBytes ?? 0,
};

/** The day as `YYYY-MM-DD`: Eden hands a day over as a Date at UTC midnight, whatever its type says. */
export function isoDay(day: string | Date): string {
  return new Date(day).toISOString().slice(0, 10);
}

/** The largest unit the peak reaches, so the scale reads in small numbers. */
function unitFor(metric: UsageMetric, peak: number): { name: string; size: number } {
  if (metric === "storage") {
    return peak >= 1024 ** 3 ? { name: "GB", size: 1024 ** 3 } : { name: "MB", size: 1024 ** 2 };
  }
  return peak >= 2 * 3600 ? { name: "hours", size: 3600 } : { name: "minutes", size: 60 };
}

/** One measure of each day, in one unit, with the text a bar says. */
export function usageSeries(daily: readonly Day[], metric: UsageMetric) {
  const read = RAW[metric];
  const unit = unitFor(metric, Math.max(0, ...daily.map((day) => read(day))));
  const points = daily.map((day) => {
    const value = read(day) / unit.size;
    const text = value.toLocaleString("en-US", { maximumFractionDigits: 1 });
    return { day: isoDay(day.day), value, label: `${formatDay(day.day)}: ${text} ${unit.name}` };
  });
  return { points, unit: unit.name };
}
