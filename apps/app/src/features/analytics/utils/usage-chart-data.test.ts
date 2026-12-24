import { describe, expect, test } from "vitest";

import { isoDay, usageChartTitle, usageSeries } from "#app/features/analytics/utils/usage-chart-data";

const day = { day: "2026-12-02", storageBytes: null, encodedSeconds: 1800, deliveredSeconds: 4 * 3600, views: 3 };

describe("usageSeries", () => {
  test("reads each measure in the unit its peak reaches", () => {
    expect(usageSeries([day], "played")).toEqual({
      points: [{ day: "2026-12-02", value: 4, text: "4 hours" }],
      unit: "hours",
      step: "day",
    });
    expect(usageSeries([day], "transcoded").points[0]?.text).toBe("30 minutes");
    expect(usageSeries([day], "storage").points[0]?.value).toBe(0);
    expect(usageSeries([day], "views").points[0]?.text).toBe("3 views");
  });

  test("reads a period longer than a month by week: use adds up, storage is its most", () => {
    const days = Array.from({ length: 40 }, (_, index) => ({
      ...day,
      day: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
      storageBytes: index === 1 ? 2 * 1024 ** 3 : 1024 ** 3,
    }));
    const views = usageSeries(days, "views");
    expect(views.step).toBe("week");
    expect(views.points).toHaveLength(6);
    expect(views.points[0]?.value).toBe(21);
    expect(views.points[5]?.value).toBe(15);
    expect(usageSeries(days, "storage").points[0]?.value).toBe(2);
  });

  test("names the chart", () => {
    expect(usageChartTitle("played", "hours", "day")).toBe("Hours played per day");
    expect(usageChartTitle("storage", "GB", "week")).toBe("GB stored per week");
    expect(usageChartTitle("views", "views", "day")).toBe("Views per day");
  });

  test("names a day however the API client hands it over", () => {
    expect(isoDay(new Date("2026-12-02T00:00:00Z"))).toBe("2026-12-02");
  });
});
