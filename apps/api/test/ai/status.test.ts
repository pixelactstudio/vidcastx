import { aiRunStatus } from "@server/ai/status";
import { describe, expect, it } from "bun:test";

describe("aiRunStatus", () => {
  it("is disabled without stages when AI is off, none when it is on", () => {
    expect(aiRunStatus([], false)).toBe("disabled");
    expect(aiRunStatus([], true)).toBe("none");
  });

  it("fails the run when any stage failed", () => {
    expect(aiRunStatus(["completed", "failed", "pending"], true)).toBe("failed");
  });

  it("is processing while a stage runs or once some have completed", () => {
    expect(aiRunStatus(["processing", "pending"], true)).toBe("processing");
    expect(aiRunStatus(["completed", "pending"], true)).toBe("processing");
  });

  it("is pending before anything started and completed when everything did", () => {
    expect(aiRunStatus(["pending", "pending"], true)).toBe("pending");
    expect(aiRunStatus(["completed", "completed"], true)).toBe("completed");
  });
});
