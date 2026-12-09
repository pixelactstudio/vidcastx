import { describe, expect, it } from "vitest";

import type { LiveStreamStatus } from "#app/features/live-streams/utils/live-status";
import { isLiveStatus, LIVE_STATUS_LABELS, liveStatusTone } from "#app/features/live-streams/utils/live-status";

describe("live status", () => {
  it("is live while a session is open: connected, active or reconnecting", () => {
    const statuses: LiveStreamStatus[] = ["idle", "connected", "active", "disconnected", "disabled"];
    expect(statuses.filter((status) => isLiveStatus(status))).toEqual(["connected", "active", "disconnected"]);
  });

  it("labels and colours each status", () => {
    expect(LIVE_STATUS_LABELS.active).toBe("Live");
    expect(LIVE_STATUS_LABELS.disconnected).toBe("Reconnecting");
    expect(liveStatusTone("active")).toBe("live");
    expect(liveStatusTone("connected")).toBe("progress");
    expect(liveStatusTone("disconnected")).toBe("progress");
    expect(liveStatusTone("disabled")).toBe("danger");
    expect(liveStatusTone("idle")).toBe("neutral");
  });
});
