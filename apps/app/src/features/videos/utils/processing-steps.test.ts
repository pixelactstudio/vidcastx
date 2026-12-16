import { describe, expect, it } from "vitest";

import { processingSteps } from "./processing-steps";

function statuses(status: Parameters<typeof processingSteps>[0]) {
  return processingSteps(status).map((step) => step.status);
}

describe("processingSteps", () => {
  it("starts at the upload for a draft", () => {
    expect(statuses("draft")).toEqual(["current", "upcoming", "upcoming", "upcoming"]);
  });

  it("waits in the queue once uploaded", () => {
    expect(statuses("uploaded")).toEqual(["complete", "current", "upcoming", "upcoming"]);
    expect(statuses("queued")).toEqual(["complete", "current", "upcoming", "upcoming"]);
  });

  it("transcodes once a worker picked it up", () => {
    expect(statuses("dispatched")).toEqual(["complete", "complete", "current", "upcoming"]);
    expect(statuses("processing")).toEqual(["complete", "complete", "current", "upcoming"]);
  });

  it("completes every step when ready", () => {
    expect(statuses("ready")).toEqual(["complete", "complete", "complete", "complete"]);
    expect(processingSteps("ready").some((step) => step.failed)).toBe(false);
  });

  it("marks the transcode step as failed", () => {
    const steps = processingSteps("failed");
    expect(steps.map((step) => step.failed)).toEqual([false, false, true, false]);
    expect(steps[2]?.status).toBe("current");
  });
});
