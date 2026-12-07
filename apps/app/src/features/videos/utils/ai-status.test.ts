import { describe, expect, it } from "vitest";

import { aiStatusLabel, canRerunAi } from "./ai-status";

describe("canRerunAi", () => {
  const base = { videoStatus: "ready", aiStatus: "completed", canManage: true } as const;

  it("allows a manager to re-run a finished run", () => {
    expect(canRerunAi(base)).toBe(true);
    expect(canRerunAi({ ...base, aiStatus: "failed" })).toBe(true);
    expect(canRerunAi({ ...base, aiStatus: "none" })).toBe(true);
  });

  it("is refused for members", () => {
    expect(canRerunAi({ ...base, canManage: false })).toBe(false);
  });

  it("waits for the video to be ready", () => {
    expect(canRerunAi({ ...base, videoStatus: "processing" })).toBe(false);
  });

  it("is refused while a run is in progress or when AI is off", () => {
    expect(canRerunAi({ ...base, aiStatus: "pending" })).toBe(false);
    expect(canRerunAi({ ...base, aiStatus: "processing" })).toBe(false);
    expect(canRerunAi({ ...base, aiStatus: "disabled" })).toBe(false);
  });
});

describe("aiStatusLabel", () => {
  it("describes every status", () => {
    expect(aiStatusLabel("disabled")).toContain("not configured");
    expect(aiStatusLabel("completed")).toContain("ready");
  });
});
