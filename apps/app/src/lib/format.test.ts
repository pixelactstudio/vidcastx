import { describe, expect, it, vi } from "vitest";

import {
  formatBytes,
  formatDate,
  formatDateTime,
  formatDayOrTime,
  formatShortDate,
  formatTime,
  formatDayShort,
  formatDuration,
  formatCompact,
  formatLength,
  formatRelative,
  formatViews,
  formatWhen,
} from "#app/lib/format";

describe("formatDuration", () => {
  it.each([
    [0, "0:00"],
    [5, "0:05"],
    [65, "1:05"],
    [599.9, "9:59"],
    [3723, "1:02:03"],
  ])("formats %d seconds as %s", (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });

  it("shows a dash when the duration is unknown or invalid", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(undefined)).toBe("—");
    expect(formatDuration(-1)).toBe("—");
    expect(formatDuration(Number.NaN)).toBe("—");
  });
});

describe("short forms", () => {
  it("shortens counts", () => {
    expect(formatCompact(842)).toBe("842");
    expect(formatCompact(48_210)).toBe("48.2k");
  });

  it("says how long ago", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(formatRelative("2026-12-22T11:59:30Z", now)).toBe("just now");
    expect(formatRelative("2026-12-22T11:18:00Z", now)).toBe("42 min ago");
    expect(formatRelative("2026-12-22T10:30:00Z", now)).toBe("1 hour ago");
    expect(formatRelative("2026-12-21T09:00:00Z", now)).toBe("yesterday");
    expect(formatRelative("2026-12-10T12:00:00Z", now)).toBe("1 week ago");
    expect(formatRelative("2026-12-23T12:00:00Z", now)).toBe("just now");
    expect(formatRelative("nonsense", now)).toBe("—");
  });

  it("sums up a length", () => {
    expect(formatLength(41)).toBe("41 s");
    expect(formatLength(2760)).toBe("46 min");
    expect(formatLength(3900)).toBe("1 h 05 min");
  });
});

describe("formatDayOrTime", () => {
  it("shows the time for today and the date otherwise", () => {
    const now = new Date(2026, 11, 8, 14, 20).getTime();
    expect(formatDayOrTime(new Date(2026, 11, 8, 13, 52), now)).toMatch(/^1:52\sPM$/);
    expect(formatDayOrTime(new Date(2026, 11, 6, 13, 52), now)).toBe("Dec 6, 2026");
    expect(formatDayOrTime("nonsense", now)).toBe("—");
  });
});

describe("formatViews", () => {
  it("pluralises", () => {
    expect(formatViews(0)).toBe("0 views");
    expect(formatViews(1)).toBe("1 view");
    expect(formatViews(1234)).toBe("1,234 views");
  });
});

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [512, "512 B"],
    [1536, "1.5 KB"],
    [5 * 1024 * 1024, "5.0 MB"],
    [300 * 1024 * 1024, "300 MB"],
    [2.5 * 1024 ** 3, "2.5 GB"],
  ])("formats %d bytes as %s", (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe("formatDate", () => {
  it("formats in the zone it is given (WEB-34)", () => {
    expect(formatDate("2026-12-09T02:00:00.000Z", "America/New_York")).toBe("Dec 8, 2026");
    expect(formatDate("2026-12-08T20:00:00.000Z", "Australia/Sydney")).toBe("Dec 9, 2026");
  });

  it("formats ISO strings and dates", () => {
    expect(formatDate("2026-12-08T10:00:00.000Z", "UTC")).toBe("Dec 8, 2026");
    expect(formatDate(new Date("2026-01-02T00:00:00Z"), "UTC")).toBe("Jan 2, 2026");
  });

  it("leaves the zone to the browser when none is given", () => {
    const format = vi.spyOn(Date.prototype, "toLocaleDateString");
    formatDate("2026-12-08T10:00:00.000Z");
    expect(format).toHaveBeenLastCalledWith("en-US", expect.objectContaining({ timeZone: undefined }));
    format.mockRestore();
  });

  it("shows a dash for missing or invalid dates", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not a date")).toBe("—");
  });
});

describe("formatDateTime", () => {
  it("shows the date and the time in the given zone", () => {
    // ICU puts a narrow no-break space before the day period; \s matches it.
    expect(formatDateTime("2026-12-08T15:04:00.000Z", "UTC")).toMatch(/^Dec 8, 2026, 3:04\sPM$/);
  });

  it("shows a dash for a value that is not a date", () => {
    expect(formatDateTime("not a date")).toBe("—");
  });
});

describe("formatShortDate and formatTime", () => {
  it("leave out the year, and say the time of day", () => {
    expect(formatShortDate("2026-12-04T11:08:00Z", "UTC")).toBe("Dec 4");
    expect(formatTime("2026-12-04T11:08:00Z", "UTC")).toBe("11:08 AM");
  });

  it("show a dash for a value that is no date", () => {
    expect(formatShortDate("soon")).toBe("—");
    expect(formatTime("soon")).toBe("—");
  });
});

describe("formatWhen", () => {
  const now = new Date(2026, 11, 8, 18, 0);

  it("dates a moment as far as it needs", () => {
    expect(formatWhen(new Date(2026, 11, 8, 13, 52), now)).toMatch(/^1:52\sPM$/);
    expect(formatWhen(new Date(2026, 11, 7, 16, 18), now)).toMatch(/^Dec 7, 4:18\sPM$/);
    expect(formatWhen(new Date(2025, 10, 20, 17, 6), now)).toMatch(/^Nov 20, 2025, 5:06\sPM$/);
  });
});

describe("formatDayShort", () => {
  const now = new Date(2026, 11, 8, 18, 0);

  it("leaves this year out", () => {
    expect(formatDayShort(new Date(2026, 11, 8, 14, 14), now)).toMatch(/^2:14\sPM$/);
    expect(formatDayShort(new Date(2026, 11, 2, 9, 0), now)).toBe("Dec 2");
    expect(formatDayShort(new Date(2025, 2, 9, 9, 0), now)).toBe("Mar 9, 2025");
  });
});
