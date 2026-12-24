import { describe, expect, it } from "vitest";

import { viewsSeries } from "#app/features/analytics/utils/views-series";

const daily = ["01", "02", "03", "04", "05", "06", "07", "08", "09"].map((day) => ({
  day: `2026-12-${day}`,
  views: 10,
  uniqueViewers: 8,
  watchSeconds: 60,
  completions: 4,
}));
const annotations = [{ id: "ann_1", day: "2026-12-05", label: "Newsletter send", videoId: null }];

describe("viewsSeries", () => {
  it("draws a point for each day, with its notes", () => {
    const days = viewsSeries({ daily, annotations }, false);

    expect(days).toHaveLength(9);
    expect(days[4]).toMatchObject({ title: "Sat, Dec 5", views: 10, notes: ["Newsletter send"] });
  });

  it("adds up whole weeks that end with the last day", () => {
    const weeks = viewsSeries({ daily, annotations }, true);

    expect(weeks).toEqual([
      { key: "2026-12-03", title: "Dec 3 to Dec 9", views: 70, watchSeconds: 420, notes: ["Newsletter send"] },
    ]);
  });
});
