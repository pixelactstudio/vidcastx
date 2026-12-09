import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { LiveRecordingJobData } from "@vidcastx/queue/types";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { liveRecordingQueue, liveRecordingQueueFor } from "@vidcastx/queue";
import { liveRecordingQueueName } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import type { RecordingReport } from "../api";
import { startRecordingWorker } from "./recording-worker";

let root = "";
let sequence = 0;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "live-recording-worker-"));
});

afterEach(async () => {
  await liveRecordingQueue.obliterate({ force: true });
  await liveRecordingQueueFor("b").obliterate({ force: true });
  await rm(root, { recursive: true, force: true });
});

afterAll(async () => {
  await Promise.all([liveRecordingQueue.close(), liveRecordingQueueFor("b").close()]);
  redis.disconnect();
});

type ReportRecording = (sessionId: string, videoId: string, report: RecordingReport) => Promise<"reported" | "gone">;

function jobData(): LiveRecordingJobData {
  sequence += 1;
  return {
    sessionId: `lss_${String(sequence)}`,
    streamId: "ls_1",
    orgId: "org_1",
    videoId: "vid_1",
    uploadKey: "raw/org_1/vid_1.mp4",
    startedAt: "2026-12-09T10:00:00.000Z",
    endedAt: "2026-12-09T11:00:00.000Z",
  };
}

/** Run the recording worker over one job until `done` holds, then close it. */
async function runJob(reportRecording: ReportRecording, done: () => boolean): Promise<void> {
  const worker = startRecordingWorker(
    { api: { reportRecording }, recordingsDir: root, upload: () => Promise.resolve(), remove: () => Promise.resolve() },
    { connection: redis, concurrency: 1 },
  );
  try {
    const data = jobData();
    // One attempt, so the first failure is the last.
    await liveRecordingQueue.add("recording", data, { jobId: data.sessionId, attempts: 1 });
    await expect.poll(done, { timeout: 10_000 }).toBe(true);
  } finally {
    await worker.close();
  }
}

describe("the recording worker", () => {
  it("processes a session's recording: one with nothing recorded fails its video", async () => {
    const reportRecording = vi.fn<ReportRecording>(() => Promise.resolve("reported"));

    await runJob(reportRecording, () => reportRecording.mock.calls.length > 0);

    expect(reportRecording).toHaveBeenCalledWith(expect.stringMatching(/^lss_/), "vid_1", {
      outcome: "failed",
      reason: "No recorded segments found",
    });
  });

  it("fails the video with the error once a job runs out of attempts", async () => {
    // The job's own report fails; the failure report that follows goes through.
    const reportRecording = vi
      .fn<ReportRecording>(() => Promise.resolve("reported"))
      .mockRejectedValueOnce(new Error("API unreachable"));

    await runJob(reportRecording, () => reportRecording.mock.calls.length > 1);

    expect(reportRecording).toHaveBeenLastCalledWith(expect.stringMatching(/^lss_/), "vid_1", {
      outcome: "failed",
      reason: "API unreachable",
    });
  });

  it("logs a failure report that does not go through", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const reportRecording = vi.fn<ReportRecording>(() => Promise.reject(new Error("API unreachable")));

    try {
      await runJob(reportRecording, () =>
        errors.mock.calls.some(([format]) => String(format).startsWith("[live] Could not report the failed recording")),
      );
    } finally {
      errors.mockRestore();
    }

    expect(reportRecording).toHaveBeenCalledTimes(2);
  });

  it("takes only its ingest server's recordings: they are on its own volume", async () => {
    const reportRecording = vi.fn<ReportRecording>(() => Promise.resolve("reported"));
    const worker = startRecordingWorker(
      {
        api: { reportRecording },
        recordingsDir: root,
        upload: () => Promise.resolve(),
        remove: () => Promise.resolve(),
      },
      { connection: redis, concurrency: 1, queue: liveRecordingQueueName("b") },
    );
    try {
      const other = jobData();
      const own = jobData();
      await liveRecordingQueue.add("recording", other, { jobId: other.sessionId, attempts: 1 });
      await liveRecordingQueueFor("b").add("recording", own, { jobId: own.sessionId, attempts: 1 });

      await expect.poll(() => reportRecording.mock.calls.length, { timeout: 10_000 }).toBe(1);

      expect(reportRecording).toHaveBeenCalledWith(own.sessionId, "vid_1", expect.anything());
      expect(await (await liveRecordingQueue.getJob(other.sessionId))?.getState()).toBe("waiting");
    } finally {
      await worker.close();
    }
  });
});
