import type { TranscodeJobData } from "@vidcastx/queue/types";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import {
  emailQueue,
  liveQueue,
  liveRecordingQueue,
  liveRecordingQueueFor,
  transcodeQueue,
  UnrecoverableError,
  videoAiQueue,
  videoIngestQueue,
  webhookDeliveryQueue,
  Worker,
} from "@vidcastx/queue";
import { liveRecordingQueueName, QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

const JOB: TranscodeJobData = { videoId: "vid_1", orgId: "org_1", s3InputKey: "raw/org_1/vid_1.mp4", userId: "usr_1" };
const SECONDS = 1000;
const WEEK_IN_SECONDS = 7 * 24 * 60 * 60;

const workers: Worker[] = [];

/** A worker on the transcode queue; closed after the test. */
function consume(processor: ConstructorParameters<typeof Worker<TranscodeJobData>>[1]) {
  const worker = new Worker<TranscodeJobData>(QUEUES.VIDEO_TRANSCODE, processor, { connection: redis });
  workers.push(worker);
  return worker;
}

afterEach(async () => {
  await Promise.all(workers.splice(0).map((worker) => worker.close(true)));
  await transcodeQueue.obliterate({ force: true });
});

afterAll(async () => {
  await Promise.all([
    transcodeQueue.close(),
    videoAiQueue.close(),
    webhookDeliveryQueue.close(),
    videoIngestQueue.close(),
    liveQueue.close(),
    liveRecordingQueue.close(),
    liveRecordingQueueFor("b").close(),
    emailQueue.close(),
  ]);
  redis.disconnect();
});

describe("queue names", () => {
  it("are the ones the transcoder and the API agree on", () => {
    expect(QUEUES).toEqual({
      VIDEO_TRANSCODE: "video-transcode",
      VIDEO_AI: "video-ai",
      VIDEO_IMAGE: "video-image",
      WEBHOOK_DELIVERY: "webhook-delivery",
      VIDEO_INGEST: "video-ingest",
      LIVE: "live",
      LIVE_RECORDING: "live-recording",
      EMAIL: "email",
    });
    expect(transcodeQueue.name).toBe("video-transcode");
    expect(videoAiQueue.name).toBe("video-ai");
    expect(webhookDeliveryQueue.name).toBe("webhook-delivery");
    expect(videoIngestQueue.name).toBe("video-ingest");
    expect(liveQueue.name).toBe("live");
    expect(liveRecordingQueue.name).toBe("live-recording");
    expect(emailQueue.name).toBe("email");
  });

  it("give each ingest server its own recordings queue, the default server the plain one", () => {
    expect(liveRecordingQueueName("default")).toBe("live-recording");
    expect(liveRecordingQueueName("b")).toBe("live-recording-b");
    expect(liveRecordingQueueFor("default")).toBe(liveRecordingQueue);
    expect(liveRecordingQueueFor("b").name).toBe("live-recording-b");
    expect(liveRecordingQueueFor("b")).toBe(liveRecordingQueueFor("b"));
  });
});

describe("a job on the transcode queue", () => {
  it("reaches a worker with its data intact", async () => {
    const received = new Promise<TranscodeJobData>((resolve) => {
      consume((job) => {
        resolve(job.data);
        return Promise.resolve();
      });
    });

    await transcodeQueue.add("transcode", JOB);

    expect(await received).toEqual(JOB);
  });

  it("is removed once it completes", async () => {
    consume(() => Promise.resolve());
    const job = await transcodeQueue.add("transcode", JOB);

    await expect.poll(() => transcodeQueue.getJob(job.id ?? ""), { timeout: 10 * SECONDS }).toBeUndefined();
  });

  it("is retried with growing delays, and kept as failed after the third attempt", async () => {
    const attemptTimes: number[] = [];
    consume(() => {
      attemptTimes.push(Date.now());
      return Promise.reject(new Error("ffmpeg crashed"));
    });
    const job = await transcodeQueue.add("transcode", JOB);

    await expect.poll(() => job.getState(), { timeout: 20 * SECONDS, interval: 200 }).toBe("failed");

    expect(attemptTimes).toHaveLength(3);
    const [first = 0, second = 0, third = 0] = attemptTimes;
    expect(second - first).toBeGreaterThanOrEqual(900);
    expect(third - second).toBeGreaterThanOrEqual(1900);
    expect(third - second).toBeGreaterThan(second - first);
    const kept = await transcodeQueue.getJob(job.id ?? "");
    expect(kept?.failedReason).toBe("ffmpeg crashed");
  });

  it("is not retried when the worker gives up for good", async () => {
    let attempts = 0;
    consume(() => {
      attempts += 1;
      return Promise.reject(new UnrecoverableError("input is not a video"));
    });
    const job = await transcodeQueue.add("transcode", JOB);

    await expect.poll(() => job.getState(), { timeout: 10 * SECONDS, interval: 100 }).toBe("failed");

    expect(attempts).toBe(1);
  });
});

describe("retry policy of each queue", () => {
  it("transcode: 3 attempts, exponential backoff from 1 second, failures kept a week (10,000 at most)", async () => {
    const job = await transcodeQueue.add("transcode", JOB);

    expect(job.opts).toMatchObject({
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: true,
      removeOnFail: { age: WEEK_IN_SECONDS, count: 10_000 },
    });
  });

  it("video AI: 3 attempts from 30 seconds apart, failures kept for 7 days", async () => {
    const job = await videoAiQueue.add("run", { videoId: "vid_1", orgId: "org_1" });

    expect(job.opts).toMatchObject({
      attempts: 3,
      backoff: { type: "exponential", delay: 30_000 },
      removeOnComplete: true,
      removeOnFail: { age: WEEK_IN_SECONDS },
    });
    await videoAiQueue.obliterate({ force: true });
  });

  it("webhook delivery: 31 attempts from 30 seconds apart (about a day), failures kept for 7 days", async () => {
    const job = await webhookDeliveryQueue.add("deliver", { deliveryId: "whd_1" });

    expect(job.opts).toMatchObject({
      attempts: 31,
      backoff: { type: "webhook", delay: 30_000 },
      removeOnComplete: true,
      removeOnFail: { age: WEEK_IN_SECONDS },
    });
    await webhookDeliveryQueue.obliterate({ force: true });
  });

  it("live: one attempt, removed when it ends so the connection can be queued again", async () => {
    const job = await liveQueue.add(
      "live",
      { streamId: "ls_1", sessionId: "lss_1", connection: 1, orgId: "org_1", mode: "standard" },
      { jobId: "lss_1-1" },
    );

    expect(job.id).toBe("lss_1-1");
    expect(job.opts).toMatchObject({ attempts: 1, removeOnComplete: true, removeOnFail: true });
    await liveQueue.obliterate({ force: true });
  });

  it("live recording: 5 attempts from 30 seconds apart keyed by the session, failures kept for 7 days", async () => {
    const data = {
      sessionId: "lss_1",
      streamId: "ls_1",
      orgId: "org_1",
      videoId: "vid_1",
      uploadKey: "raw/org_1/vid_1.mp4",
      startedAt: "2026-12-09T10:00:00.000Z",
      endedAt: "2026-12-09T11:00:00.000Z",
    };
    const job = await liveRecordingQueue.add("recording", data, { jobId: data.sessionId });

    expect(job.id).toBe("lss_1");
    expect(job.data).toEqual(data);
    expect(job.opts).toMatchObject({
      attempts: 5,
      backoff: { type: "exponential", delay: 30_000 },
      removeOnComplete: true,
      removeOnFail: { age: WEEK_IN_SECONDS },
    });
    await liveRecordingQueue.obliterate({ force: true });
  });
});
