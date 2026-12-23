import { describe, expect, it } from "vitest";

import { daysUntilPurge, isLastDay, purgeDate, purgeLabel, TRASH_RETENTION_DAYS, trashRetentionDays } from "./trash";

const NOW = Date.parse("2026-12-10T12:00:00.000Z");
const DAY = 86_400_000;

describe("purgeDate and daysUntilPurge", () => {
  it("is the full retention right after trashing", () => {
    expect(daysUntilPurge(new Date(NOW), NOW)).toBe(TRASH_RETENTION_DAYS);
    expect(purgeDate(new Date(NOW)).getTime()).toBe(NOW + TRASH_RETENTION_DAYS * DAY);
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
    expect(purgeLabel(new Date(NOW + 23 * DAY), NOW)).toBe("In 23 days");
  });

  it("says tomorrow for the last day and today once due", () => {
    expect(purgeLabel(new Date(NOW + 0.5 * DAY), NOW)).toBe("Tomorrow");
    expect(purgeLabel(new Date(NOW - DAY), NOW)).toBe("Today");
  });

  it("says so when nothing deletes it", () => {
    expect(purgeLabel(null, NOW)).toBe("Not scheduled");
  });

  it("marks only the last day", () => {
    expect(isLastDay(new Date(NOW + 2 * DAY), NOW)).toBe(false);
    expect(isLastDay(new Date(NOW + DAY), NOW)).toBe(true);
    expect(isLastDay(null, NOW)).toBe(false);
  });
});

describe("the organization's retention", () => {
  it("counts from the organization's setting, else the server's default", () => {
    const instanceDefaults = { trashRetentionDays: 14 };
    expect(trashRetentionDays({ trashRetentionDays: 7, instanceDefaults })).toBe(7);
    expect(trashRetentionDays({ trashRetentionDays: null, instanceDefaults })).toBe(14);
    expect(trashRetentionDays(undefined)).toBe(TRASH_RETENTION_DAYS);
  });
});
