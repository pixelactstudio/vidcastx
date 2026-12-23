import { describe, expect, it } from "vitest";

import {
  countryName,
  dayKey,
  deviceLabel,
  formatBig,
  formatChange,
  formatCount,
  formatCoverage,
  formatDay,
  formatRange,
  formatMonth,
  formatPerView,
  formatPlayed,
  formatExactTime,
  formatGigabyteDays,
  formatRate,
  formatRateChange,
  formatWatchTime,
  formatWeekday,
  formatWeekdayShort,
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
    expect(formatRange("2026-11-09", "2026-12-08")).toBe("Nov 9 to Dec 8");
    expect(formatRange("2025-12-24", "2026-12-23")).toBe("Dec 24, 2025 to Dec 23, 2026");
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

describe("very large and very small figures", () => {
  it("keeps counts in full below a million and short above", () => {
    expect(formatBig(131_043)).toBe("131,043");
    expect(formatBig(4_000_000)).toBe("4M");
    expect(formatBig(85_100_000)).toBe("85.1M");
    expect(formatBig(986_012_706)).toBe("986M");
    expect(formatBig(1_330_112_918)).toBe("1.3B");
    expect(formatBig(68_142, 10_000)).toBe("68.1K");
  });

  it("keeps the minutes of watch time until it is past 100,000 hours", () => {
    expect(formatPlayed(8389 * 3600 + 6 * 60)).toBe("8,389 h 06 min");
    expect(formatPlayed(3 * 3600 + 300)).toBe("3 h 05 min");
    expect(formatPlayed(87_300_000 * 3600)).toBe("87.3M h");
    expect(formatPlayed(0)).toBe("0 s");
  });

  it("says how long a view lasted", () => {
    expect(formatPerView(46.2)).toBe("46 s");
    expect(formatPerView(230)).toBe("3 min 50 s");
  });

  it("names days of a week and months of a year", () => {
    expect(formatWeekdayShort("2026-12-02")).toBe("Wed 2");
    expect(formatMonth("2025-12-09")).toBe("Dec 2025");
  });
});
