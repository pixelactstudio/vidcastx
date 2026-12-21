import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { dayKey } from "#app/features/analytics/utils/analytics-format";
import { downloadCsv } from "#app/lib/download-csv";

const HEADER = ["Day (UTC)", "Views", "Unique viewers", "Watch seconds", "Completions"];

/** Saves a report day by day, named after what it covers. */
export function downloadDaily(name: string, daily: AnalyticsReport["daily"]): void {
  const slug = name
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, "-")
    .replaceAll(/^-|-$/g, "");
  downloadCsv(
    `${slug || "video"}-analytics.csv`,
    HEADER,
    daily.map((day) => [dayKey(day.day), day.views, day.uniqueViewers, day.watchSeconds, day.completions]),
  );
}
