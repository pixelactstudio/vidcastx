import { describe, expect, it } from "vitest";

import { formatChange, deviceLabel, formatCount, formatDay, formatRate, formatWatchTime } from "./analytics-format";

describe("analytics formatting", () => {
  it("shows watch time in the largest sensible unit", () => {
    expect(formatWatchTime(0)).toBe("0 s");
    expect(formatWatchTime(45.4)).toBe("45 s");
    expect(formatWatchTime(725)).toBe("12 min");
    expect(formatWatchTime(3 * 3600 + 5 * 60 + 9)).toBe("3 h 05 min");
    expect(formatWatchTime(1200 * 3600)).toBe("1,200 h 00 min");
  });

  it("shows rates, counts, devices and days", () => {
    expect(formatRate(0.426)).toBe("43%");
    expect(formatRate(2)).toBe("100%");
    expect(formatCount(12_345)).toBe("12,345");
    expect(deviceLabel("mobile")).toBe("Phone");
    expect(formatDay("2026-12-09")).toBe("Dec 9");
    expect(formatDay(new Date("2026-12-09T00:00:00Z"))).toBe("Dec 9");
  });
});

describe("formatChange", () => {
  it("compares with the period before", () => {
    expect(formatChange(1081, 1000)).toBe("+8.1%");
    expect(formatChange(50, 100)).toBe("-50%");
    expect(formatChange(100, 100)).toBe("0%");
    expect(formatChange(100, 0)).toBeNull();
  });
});
