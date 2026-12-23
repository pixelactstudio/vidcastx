import { describe, expect, it } from "vitest";

import { bitrateChart } from "#app/features/live-streams/utils/bitrate";

const at = (second: number) => new Date(Date.UTC(2026, 11, 9, 14, 0, second)).toISOString();

describe("bitrateChart", () => {
  it("draws the history in Mb/s and marks the samples well under the median", () => {
    const chart = bitrateChart([
      { at: at(0), kbps: 6000 },
      { at: at(10), kbps: 4000 },
      { at: at(20), kbps: 6100 },
      { at: at(30), kbps: 5900 },
    ]);

    expect(chart.points.map((point) => [point.value, point.note])).toEqual([
      [6, null],
      [4, "Dip"],
      [6.1, null],
      [5.9, null],
    ]);
    expect(chart.dip).toMatch(/^Dip at \d\d:00 · 4\.0 Mb\/s$/);
  });

  it("has no dip on a steady stream", () => {
    expect(bitrateChart([{ at: at(0), kbps: 2500 }]).dip).toBeNull();
    expect(bitrateChart([]).points).toEqual([]);
  });
});
