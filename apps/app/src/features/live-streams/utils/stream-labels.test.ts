import { describe, expect, it } from "vitest";

import { lastLive, sessionStart } from "#app/features/live-streams/utils/stream-labels";

const NOW = new Date(2026, 11, 8, 15, 0).getTime();

describe("sessionStart", () => {
  it("says today for today, else the day", () => {
    expect(sessionStart(new Date(2026, 11, 8, 11, 8), NOW)).toMatch(/^Today, 11:08\sAM$/);
    expect(sessionStart(new Date(2026, 11, 7, 16, 40), NOW)).toMatch(/^Dec 7, 4:40\sPM$/);
  });
});

describe("lastLive", () => {
  it("counts from the end of the session", () => {
    const session = { startedAt: new Date(2026, 11, 1, 9, 0), endedAt: new Date(2026, 11, 1, 10, 0) };
    expect(lastLive(session, NOW)).toEqual({ full: "Dec 1, 2026", short: "Dec 1" });
  });

  it("gives the time for a session of today", () => {
    const session = { startedAt: new Date(2026, 11, 8, 13, 0), endedAt: new Date(2026, 11, 8, 13, 40) };
    expect(lastLive(session, NOW).full).toMatch(/^today, 1:40\sPM$/);
  });
});
