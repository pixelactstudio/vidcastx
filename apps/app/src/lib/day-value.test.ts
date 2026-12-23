import { describe, expect, it } from "vitest";

import { parseDayValue, toDayValue } from "./day-value";

describe("date field values", () => {
  it("reads a day as that day in the viewer's zone", () => {
    const date = parseDayValue("2026-03-07");
    expect([date?.getFullYear(), date?.getMonth(), date?.getDate(), date?.getHours()]).toEqual([2026, 2, 7, 0]);
  });

  it("keeps the time of a day with one", () => {
    expect(parseDayValue("2026-03-07T14:30")?.getHours()).toBe(14);
  });

  it("writes a date back as it was read", () => {
    expect(toDayValue(new Date(2026, 0, 9, 23, 59))).toBe("2026-01-09");
  });

  it("is nothing for an empty or broken value", () => {
    expect(parseDayValue("")).toBeUndefined();
    expect(parseDayValue("tomorrow")).toBeUndefined();
  });
});
