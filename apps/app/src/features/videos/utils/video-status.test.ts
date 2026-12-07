import { describe, expect, it } from "vitest";

import { isInFlight, pollWhileProcessing, STATUS_POLL_INTERVAL_MS, statusTone, VIDEO_STATUSES } from "./video-status";

describe("isInFlight", () => {
  it.each(["uploaded", "queued", "dispatched", "processing"] as const)("is true while %s", (status) => {
    expect(isInFlight(status)).toBe(true);
  });

  it.each(["draft", "ready", "failed"] as const)("is false once %s", (status) => {
    expect(isInFlight(status)).toBe(false);
  });
});

describe("statusTone", () => {
  it("has a tone for every status", () => {
    for (const status of VIDEO_STATUSES) expect(statusTone(status)).toBeTruthy();
  });

  it("marks the terminal statuses", () => {
    expect(statusTone("ready")).toBe("success");
    expect(statusTone("failed")).toBe("danger");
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
