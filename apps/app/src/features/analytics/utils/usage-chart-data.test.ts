import { describe, expect, test } from "vitest";

import { isoDay, usageSeries } from "#app/features/analytics/utils/usage-chart-data";

const day = { day: "2026-12-02", storageBytes: null, encodedSeconds: 1800, deliveredSeconds: 4 * 3600, views: 3 };

describe("usageSeries", () => {
  test("reads each measure in the unit its peak reaches", () => {
    expect(usageSeries([day], "played")).toEqual({
      points: [{ day: "2026-12-02", value: 4, label: "Dec 2: 4 hours" }],
      unit: "hours",
    });
    expect(usageSeries([day], "transcoded").points[0]?.label).toBe("Dec 2: 30 minutes");
    expect(usageSeries([day], "storage").points[0]?.value).toBe(0);
  });

  test("names a day however the API client hands it over", () => {
    expect(isoDay(new Date("2026-12-02T00:00:00Z"))).toBe("2026-12-02");
  });
});
