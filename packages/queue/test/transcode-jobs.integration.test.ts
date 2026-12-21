import type { TranscodeJobData } from "@vidcastx/queue/types";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import {
  cancelPendingTranscodeJob,
  removeFinishedTranscodeJobs,
  transcodeLog,
  transcodeState,
  transcodeQueue,
  UnrecoverableError,
  Worker,
} from "@vidcastx/queue";
import { QUEUES, transcodeJobId } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

const VIDEO = "vid_jobs";
const JOB: TranscodeJobData = { videoId: VIDEO, orgId: "org_1", s3InputKey: `raw/org_1/${VIDEO}.mp4`, userId: "usr_1" };

/** Add the transcode job of dispatch round `round`, as the dispatcher does. */
function addRound(round: number, delay?: number) {
  return transcodeQueue.add("process-video", JOB, { jobId: transcodeJobId(VIDEO, round), delay });
}

afterEach(async () => {
  await transcodeQueue.obliterate({ force: true });
});

afterAll(async () => {
  await transcodeQueue.close();
  redis.disconnect();
});

describe("transcodeJobId", () => {
  it("names one job per video and dispatch round", () => {
    expect(transcodeJobId("vid_a", 0)).toBe("vid_a-transcode-0");
    expect(transcodeJobId("vid_a", 2)).toBe("vid_a-transcode-2");
  });
});

describe("transcodeState (TX-19)", () => {
  it("reads the round's job progress, rounded and kept between 0 and 100", async () => {
    const job = await addRound(1);
    expect(await transcodeState(VIDEO, 1)).toMatchObject({ progress: 0, renditions: [] });

    await job.updateProgress(42.6);
    expect(await transcodeState(VIDEO, 1)).toMatchObject({ progress: 43 });

    await job.updateProgress(150);
    expect(await transcodeState(VIDEO, 1)).toMatchObject({ progress: 100, etaSeconds: null });
  });

  it("is null when the round has no job or its progress is not a number", async () => {
    expect(await transcodeState(VIDEO, 0)).toBeNull();

    const job = await addRound(0);
    await job.updateProgress({ stage: "probe" });
    expect(await transcodeState(VIDEO, 0)).toBeNull();
  });
});

describe("cancelPendingTranscodeJob (TX-14)", () => {
  it("removes a waiting or delayed job of the round", async () => {
    await addRound(0);
    await addRound(1, 60_000);

    expect(await cancelPendingTranscodeJob(VIDEO, 0)).toBe(true);
    expect(await cancelPendingTranscodeJob(VIDEO, 1)).toBe(true);
    expect(await transcodeQueue.getJob(transcodeJobId(VIDEO, 0))).toBeUndefined();
    expect(await transcodeQueue.getJob(transcodeJobId(VIDEO, 1))).toBeUndefined();
  });

  it("answers false when the round has no job", async () => {
    expect(await cancelPendingTranscodeJob(VIDEO, 3)).toBe(false);
  });
});

describe("removeFinishedTranscodeJobs (TX-06)", () => {
  it("removes the failed jobs of every round and leaves pending ones", async () => {
    const failed = new Promise<void>((resolve) => {
      const worker = new Worker<TranscodeJobData>(
        QUEUES.VIDEO_TRANSCODE,
        () => {
          throw new UnrecoverableError("unreadable source");
        },
        { connection: redis },
      );
      worker.on("failed", () => {
        void worker.close().then(resolve);
      });
    });
    await addRound(0);
    await failed;
    expect(await (await transcodeQueue.getJob(transcodeJobId(VIDEO, 0)))?.getState()).toBe("failed");

    await addRound(1);
    await removeFinishedTranscodeJobs(VIDEO, 2);

    expect(await transcodeQueue.getJob(transcodeJobId(VIDEO, 0))).toBeUndefined();
    expect(await (await transcodeQueue.getJob(transcodeJobId(VIDEO, 1)))?.getState()).toBe("waiting");
  });
});
