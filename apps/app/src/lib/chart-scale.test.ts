import { describe, expect, test } from "vitest";

import { chartTicks, spread } from "./chart-scale";

describe("chartTicks", () => {
  test("covers the peak with round, whole steps", () => {
    expect(chartTicks(196)).toEqual([0, 50, 100, 150, 200]);
    expect(chartTicks(10)).toEqual([0, 5, 10, 15, 20]);
    expect(chartTicks(1234)).toEqual([0, 500, 1000, 1500, 2000]);
  });

  test("still draws a scale when there is nothing to show", () => {
    expect(chartTicks(0)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("spread", () => {
  test("keeps the ends", () => {
    expect(spread([1, 2, 3, 4, 5, 6, 7, 8, 9], 3)).toEqual([1, 5, 9]);
    expect(spread([1, 2], 5)).toEqual([1, 2]);
  });
});
