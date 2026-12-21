import { describe, expect, it } from "vitest";

import { daysUntilPurge, purgeLabel, purgeUrgency, TRASH_RETENTION_DAYS, trashRetentionDays } from "./trash";

const NOW = Date.parse("2026-12-10T12:00:00.000Z");
const DAY = 86_400_000;

describe("daysUntilPurge", () => {
  it("is the full retention right after trashing", () => {
    expect(daysUntilPurge(new Date(NOW), NOW)).toBe(TRASH_RETENTION_DAYS);
  });

  it("rounds a part day up", () => {
    expect(daysUntilPurge(new Date(NOW - 10.5 * DAY), NOW)).toBe(20);
  });

  it("never goes below zero", () => {
    expect(daysUntilPurge(new Date(NOW - 40 * DAY).toISOString(), NOW)).toBe(0);
  });
});

describe("purgeLabel", () => {
  it("counts the days left", () => {
    expect(purgeLabel(new Date(NOW - 7 * DAY), NOW)).toBe("in 23 days");
  });

  it("says tomorrow for the last day", () => {
    expect(purgeLabel(new Date(NOW - 29.5 * DAY), NOW)).toBe("Tomorrow");
  });

  it("says today once the purge is due", () => {
    expect(purgeLabel(new Date(NOW - 31 * DAY), NOW)).toBe("Today");
  });
});

describe("purgeUrgency", () => {
  it("warns in the last week and again on the last day", () => {
    expect(purgeUrgency(new Date(NOW - 10 * DAY), NOW)).toBe("none");
    expect(purgeUrgency(new Date(NOW - 24 * DAY), NOW)).toBe("soon");
    expect(purgeUrgency(new Date(NOW - 29.5 * DAY), NOW)).toBe("last-day");
  });
});

describe("the organization's retention", () => {
  it("counts from the organization's setting, else the server's default", () => {
    const instanceDefaults = { trashRetentionDays: 14 };
    expect(trashRetentionDays({ trashRetentionDays: 7, instanceDefaults })).toBe(7);
    expect(trashRetentionDays({ trashRetentionDays: null, instanceDefaults })).toBe(14);
    expect(trashRetentionDays(undefined)).toBe(TRASH_RETENTION_DAYS);
  });

  it("shortens the countdown", () => {
    expect(purgeLabel(new Date(NOW - 5 * DAY), NOW, 7)).toBe("in 2 days");
  });
});
