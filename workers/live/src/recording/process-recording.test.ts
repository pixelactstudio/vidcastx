import type { LiveRecordingJobData } from "@vidcastx/queue/types";
import { describe, expect, it, vi } from "vitest";

import { reportIfOutOfAttempts } from "./process-recording";

const DATA: LiveRecordingJobData = {
  sessionId: "lss_1",
  streamId: "ls_1",
  orgId: "org_1",
  videoId: "vid_1",
  uploadKey: "raw/org_1/vid_1.mp4",
  startedAt: "2026-12-09T10:00:00.000Z",
  endedAt: "2026-12-09T11:00:00.000Z",
};

function fakeApi() {
  return { reportRecording: vi.fn(() => Promise.resolve("reported" as const)) };
}

describe("reportIfOutOfAttempts", () => {
  it("fails the video once the last attempt failed", async () => {
    const api = fakeApi();

    const reported = await reportIfOutOfAttempts(
      { data: DATA, attemptsMade: 5, opts: { attempts: 5 } },
      new Error("Upload timed out"),
      api,
    );

    expect(reported).toBe(true);
    expect(api.reportRecording).toHaveBeenCalledWith("lss_1", "vid_1", {
      outcome: "failed",
      reason: "Upload timed out",
    });
  });

  it("treats a job without its own attempts setting as having one", async () => {
    const api = fakeApi();

    expect(await reportIfOutOfAttempts({ data: DATA, attemptsMade: 1, opts: {} }, new Error("Join failed"), api)).toBe(
      true,
    );
    expect(api.reportRecording).toHaveBeenCalledWith("lss_1", "vid_1", { outcome: "failed", reason: "Join failed" });
  });

  it("waits while attempts are left, and never reports a recording without a video", async () => {
    const api = fakeApi();

    expect(
      await reportIfOutOfAttempts({ data: DATA, attemptsMade: 2, opts: { attempts: 5 } }, new Error("x"), api),
    ).toBe(false);
    expect(
      await reportIfOutOfAttempts(
        { data: { ...DATA, videoId: null, uploadKey: null }, attemptsMade: 5, opts: { attempts: 5 } },
        new Error("x"),
        api,
      ),
    ).toBe(false);
    expect(await reportIfOutOfAttempts(undefined, new Error("x"), api)).toBe(false);
    expect(api.reportRecording).not.toHaveBeenCalled();
  });
});
