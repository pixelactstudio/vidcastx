import { describe, expect, it } from "vitest";

import { broadcastSteps } from "#app/features/live-streams/utils/broadcast-steps";

const states = (...args: Parameters<typeof broadcastSteps>) => broadcastSteps(...args).map((step) => step.state);

describe("broadcastSteps", () => {
  it("goes one step at a time", () => {
    expect(states("off", false)).toEqual(["current", "waiting", "waiting"]);
    expect(states("ready", true)).toEqual(["done", "current", "waiting"]);
    expect(states("connecting", true)).toEqual(["done", "done", "current"]);
  });

  it("marks the step that failed", () => {
    expect(states("failed", false)).toEqual(["failed", "waiting", "waiting"]);
    expect(states("failed", true)).toEqual(["done", "done", "failed"]);
  });
});
