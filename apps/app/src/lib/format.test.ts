import { describe, expect, it } from "vitest";

import { formatBytes, formatDate, formatDateTime, formatDuration, formatViews } from "#app/lib/format";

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

  it("formats ISO strings and dates in UTC", () => {
    expect(formatDate("2026-12-08T10:00:00.000Z")).toBe("Dec 8, 2026");
    expect(formatDate(new Date("2026-01-02T00:00:00Z"))).toBe("Jan 2, 2026");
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
