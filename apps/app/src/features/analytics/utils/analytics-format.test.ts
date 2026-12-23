import { describe, expect, it } from "vitest";

import {
  countryName,
  dayKey,
  deviceLabel,
  formatChange,
  formatCount,
  formatCoverage,
  formatDay,
  formatExactTime,
  formatGigabyteDays,
  formatRate,
  formatRateChange,
  formatWatchTime,
  formatWeekday,
} from "./analytics-format";

describe("analytics formatting", () => {
  it("shows watch time in the largest sensible unit", () => {
    expect(formatWatchTime(0)).toBe("0 s");
    expect(formatWatchTime(45.4)).toBe("45 s");
    expect(formatWatchTime(725)).toBe("12 min");
    expect(formatWatchTime(3 * 3600 + 5 * 60 + 9)).toBe("3 h 05 min");
    expect(formatWatchTime(1200 * 3600)).toBe("1,200 h");
  });

  it("keeps the minutes of a time that is billed for, and rounds large storage", () => {
    expect(formatExactTime(725)).toBe("12 min");
    expect(formatExactTime(3600)).toBe("1 h 00 min");
    expect(formatExactTime(3635 * 3600 + 39 * 60)).toBe("3,635 h 39 min");
    expect(formatGigabyteDays(7_925_400_000_000)).toBe("7,925 GB-days");
    expect(formatGigabyteDays(5_000_000_000)).toBe("5.00 GB-days");
  });

  it("says what a total covers", () => {
    const today = new Date("2026-12-08T12:00:00Z");
    expect(formatCoverage("2026-12-01", "2026-12-08", today)).toBe("Dec 1–8");
    expect(formatCoverage("2026-09-10", "2026-12-08", today)).toBe("Sep 10 to Dec 8");
    expect(formatCoverage("2026-12-01", "2026-12-01", today)).toBe("Dec 1");
    expect(formatCoverage("2025-12-09", "2026-12-08", today)).toBe("Since Dec 9, 2025");
    expect(formatCoverage("2025-12-01", "2026-01-31", today)).toBe("Dec 1, 2025 to Jan 31, 2026");
  });

  it("shows rates, counts, devices and days", () => {
    expect(formatRate(0.426)).toBe("43%");
    expect(formatRate(2)).toBe("100%");
    expect(formatCount(12_345)).toBe("12,345");
    expect(deviceLabel("mobile")).toBe("Phone");
    expect(formatDay("2026-12-09")).toBe("Dec 9");
    expect(formatDay(new Date("2026-12-09T00:00:00Z"))).toBe("Dec 9");
    expect(formatWeekday("2026-12-14")).toBe("Mon, Dec 14");
    expect(dayKey(new Date("2026-12-09T00:00:00Z"))).toBe("2026-12-09");
    expect(countryName("PT")).toBe("Portugal");
    expect(countryName("?")).toBe("?");
  });
});

describe("formatChange", () => {
  it("compares with the period before", () => {
    expect(formatChange(1081, 1000)).toBe("+8.1%");
    expect(formatChange(50, 100)).toBe("-50%");
    expect(formatChange(100, 100)).toBe("0%");
    expect(formatChange(100, 0)).toBeNull();
  });

  it("compares rates in points", () => {
    expect(formatRateChange(0.58, 0.56)).toBe("+2 pts");
    expect(formatRateChange(0.61, 0.64)).toBe("-3 pts");
    expect(formatRateChange(0.601, 0.599)).toBeNull();
  });
});
