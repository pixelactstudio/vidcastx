import path from "node:path";
import { describe, expect, it } from "vitest";

import { jobWorkspacePath } from "./workspace";

describe("jobWorkspacePath", () => {
  it("gives each job its own directory, even for the same video", () => {
    expect(jobWorkspacePath("/tmp", "job-1")).not.toBe(jobWorkspacePath("/tmp", "job-2"));
  });

  it("is stable for one job, so a retry of the same job reuses its workspace", () => {
    expect(jobWorkspacePath("/tmp", "job-1")).toBe(path.join("/tmp", "vidcastx-transcode-job-1"));
  });

  it("falls back to a unique directory when BullMQ gave the job no id", () => {
    expect(jobWorkspacePath("/tmp", undefined)).not.toBe(jobWorkspacePath("/tmp", undefined));
  });

  it("cannot be steered outside the temp directory by a hostile id", () => {
    const resolved = jobWorkspacePath("/tmp", "../../etc");
    expect(path.dirname(resolved)).toBe("/tmp");
  });
});
