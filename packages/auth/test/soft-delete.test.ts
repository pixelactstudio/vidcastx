import { describe, expect, it } from "vitest";

import { isPastGracePeriod, purgeDate, SOFT_DELETE_GRACE_DAYS, softDeletePurgeCutoff } from "../src/soft-delete";

const NOW = new Date("2026-12-10T12:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;

describe("soft delete grace period", () => {
  it("lasts 30 days from the deletion request", () => {
    expect(SOFT_DELETE_GRACE_DAYS).toBe(30);
    expect(softDeletePurgeCutoff(NOW)).toEqual(new Date("2026-11-10T12:00:00Z"));
  });

  it("is over exactly 30 days after the deletion", () => {
    expect(isPastGracePeriod(new Date(NOW.getTime() - 30 * DAY_MS), NOW)).toBe(true);
    expect(isPastGracePeriod(new Date(NOW.getTime() - 30 * DAY_MS + 1), NOW)).toBe(false);
    expect(isPastGracePeriod(NOW, NOW)).toBe(false);
  });
});

describe("purgeDate", () => {
  it("is the grace period after the deletion", () => {
    expect(purgeDate(NOW)).toEqual(new Date("2027-01-09T12:00:00Z"));
    expect(isPastGracePeriod(NOW, purgeDate(NOW))).toBe(true);
  });
});
