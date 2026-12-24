import { describe, expect, it } from "vitest";

import { isInFlight, pollWhileProcessing, pollWhileUnfinished, STATUS_POLL_INTERVAL_MS } from "./video-status";

describe("isInFlight", () => {
  it.each(["uploaded", "queued", "dispatched", "processing"] as const)("is true while %s", (status) => {
    expect(isInFlight(status)).toBe(true);
  });

  it.each(["draft", "ready", "failed"] as const)("is false once %s", (status) => {
    expect(isInFlight(status)).toBe(false);
  });
});

describe("pollWhileProcessing", () => {
  it("polls while any video is processing", () => {
    expect(pollWhileProcessing(["ready", "processing"])).toBe(STATUS_POLL_INTERVAL_MS);
  });

  it("stops when everything has settled", () => {
    expect(pollWhileProcessing(["ready", "failed", "draft"])).toBe(false);
    expect(pollWhileProcessing([])).toBe(false);
    expect(pollWhileProcessing(undefined)).toBe(false);
  });
});

describe("pollWhileUnfinished", () => {
  it("also waits for a draft's file, and stops once the video has settled", () => {
    expect(pollWhileUnfinished(["draft"])).toBe(STATUS_POLL_INTERVAL_MS);
    expect(pollWhileUnfinished(["ready", "draft"])).toBe(STATUS_POLL_INTERVAL_MS);
    expect(pollWhileUnfinished(["queued"])).toBe(STATUS_POLL_INTERVAL_MS);
    expect(pollWhileUnfinished(["ready"])).toBe(false);
    expect(pollWhileUnfinished([])).toBe(false);
  });
});
