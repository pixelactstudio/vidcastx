import { describe, expect, it } from "vitest";

import type { LiveStreamStatus } from "#app/features/live-streams/utils/live-status";
import {
  isLiveStatus,
  LIVE_STATUS_LABELS,
  matchesLiveFilter,
} from "#app/features/live-streams/utils/live-status";

describe("live status", () => {
  it("is live while a session is open: connected, active or reconnecting", () => {
    const statuses: LiveStreamStatus[] = ["idle", "connected", "active", "disconnected", "disabled"];
    expect(statuses.filter((status) => isLiveStatus(status))).toEqual(["connected", "active", "disconnected"]);
  });

  it("labels each status", () => {
    expect(LIVE_STATUS_LABELS.active).toBe("Live");
    expect(LIVE_STATUS_LABELS.disconnected).toBe("Reconnecting");
  });
});

describe("matchesLiveFilter", () => {
  it("keeps everything for all", () => {
    expect(matchesLiveFilter("disabled", "all")).toBe(true);
  });

  it("counts connecting and reconnecting streams as live now", () => {
    expect(matchesLiveFilter("connected", "live")).toBe(true);
    expect(matchesLiveFilter("disconnected", "live")).toBe(true);
    expect(matchesLiveFilter("idle", "live")).toBe(false);
  });

  it("matches idle and disabled exactly", () => {
    expect(matchesLiveFilter("idle", "idle")).toBe(true);
    expect(matchesLiveFilter("active", "idle")).toBe(false);
    expect(matchesLiveFilter("disabled", "disabled")).toBe(true);
  });
});
