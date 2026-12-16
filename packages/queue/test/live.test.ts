import { describe, expect, it } from "vitest";

import { LIVE_ENDED_CHANNEL, liveEndedKey, liveOwnerKey } from "@vidcastx/queue/types";

// The API writes these and the live worker reads them: the strings are the contract between the two.
describe("live Redis names", () => {
  it("announces an ended session on live:ended and flags it under live:ended:<session id>", () => {
    expect(LIVE_ENDED_CHANNEL).toBe("live:ended");
    expect(liveEndedKey("lss_abc")).toBe("live:ended:lss_abc");
  });

  it("registers the worker serving a stream under live:owner:<stream id>", () => {
    expect(liveOwnerKey("ls_abc")).toBe("live:owner:ls_abc");
  });
});
