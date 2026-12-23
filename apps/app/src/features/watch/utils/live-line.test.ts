import { describe, expect, test } from "vitest";

import { liveLine } from "./live-line";

const NOW = new Date("2026-12-09T15:00:00Z");

describe("liveLine", () => {
  test("says since when a stream is live", () => {
    const line = liveLine({ startedAt: "2026-12-09T11:08:00Z", lastSessionEndedAt: null }, NOW, "UTC");
    expect(line).toBe("Live since 11:08 AM");
  });

  test("says when it ended, with the day when that was not today", () => {
    const ended = (at: string) => liveLine({ startedAt: null, lastSessionEndedAt: at }, NOW, "UTC");
    expect(ended("2026-12-09T13:15:00Z")).toBe("Ended today at 1:15 PM");
    expect(ended("2026-12-06T13:15:00Z")).toBe("Ended Dec 6 at 1:15 PM");
    expect(ended("2025-12-06T13:15:00Z")).toBe("Ended Dec 6, 2025 at 1:15 PM");
  });

  test("says nothing before a stream's first session", () => {
    expect(liveLine({ startedAt: null, lastSessionEndedAt: null }, NOW)).toBeNull();
  });
});
