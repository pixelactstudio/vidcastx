import { describe, expect, it } from "vitest";

import type { LiveStreamStatus } from "#app/features/live-streams/utils/live-status";
import { isLiveStatus, LIVE_STATUS_LABELS, liveFilterQuery } from "#app/features/live-streams/utils/live-status";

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

describe("liveFilterQuery", () => {
  it("asks for nothing when all streams are wanted", () => {
    expect(liveFilterQuery("all")).toEqual({});
  });

  it("asks for every stream with a session for Live now", () => {
    expect(liveFilterQuery("live")).toEqual({ live: true });
  });

  it("asks for idle and disabled by status", () => {
    expect(liveFilterQuery("idle")).toEqual({ status: "idle" });
    expect(liveFilterQuery("disabled")).toEqual({ status: "disabled" });
  });
});
