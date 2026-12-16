import { describe, expect, it } from "vitest";

import { daysUntilPurge, purgeLabel, TRASH_RETENTION_DAYS, trashRetentionDays } from "./trash";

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
    expect(purgeLabel(new Date(NOW - 7 * DAY), NOW)).toBe("Deleted in 23 days");
  });

  it("says tomorrow for the last day", () => {
    expect(purgeLabel(new Date(NOW - 29.5 * DAY), NOW)).toBe("Deleted tomorrow");
  });

  it("says today once the purge is due", () => {
    expect(purgeLabel(new Date(NOW - 31 * DAY), NOW)).toBe("Deleted today");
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
    expect(purgeLabel(new Date(NOW - 5 * DAY), NOW, 7)).toBe("Deleted in 2 days");
  });
});
