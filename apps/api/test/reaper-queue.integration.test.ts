import { dispatchFairly } from "@server/modules/internal/dispatcher";
import { reapStaleVideos } from "@server/modules/internal/reaper";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { transcodeQueue } from "@vidcastx/queue";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

const config = { timeoutMs: 60 * 60_000, maxRequeues: 2 };

async function load(videoId: string) {
  const [row] = await db.select().from(videos).where(eq(videos.id, videoId));
  if (!row) throw new Error(`video ${videoId} vanished`);
  return row;
}

/** Transcode jobs on the real BullMQ queue (no worker runs in tests, so they wait) for one video. */
async function jobsFor(videoId: string) {
  const jobs = await transcodeQueue.getJobs(["waiting", "delayed", "prioritized", "active", "failed"]);
  return jobs.filter((job) => job.data.videoId === videoId);
}

/** Dispatch one queued video onto BullMQ, then make it look untouched for two hours. */
async function dispatchedLongAgo() {
  const session = await createSession();
  const video = await insertVideo(session.orgId, { status: "queued", uploaderId: session.userId });
  await dispatchFairly();
  expect((await load(video.id)).status).toBe("dispatched");
  await db
    .update(videos)
    .set({ updatedAt: new Date(Date.now() - 2 * 60 * 60_000) })
    .where(eq(videos.id, video.id));
  return video;
}

describe("reaper and the BullMQ queue (TX-07)", () => {
  it("leaves a dispatched video alone while its job still waits in the queue", async () => {
    const video = await dispatchedLongAgo();

    const result = await reapStaleVideos(config);

    expect(result).toEqual({ requeued: 0, failed: 0 });
    expect((await load(video.id)).status).toBe("dispatched");
    expect(await jobsFor(video.id)).toHaveLength(1);
  });

  it("never fails a video that only waited, however often the reaper runs", async () => {
    const video = await dispatchedLongAgo();

    for (let run = 0; run < config.maxRequeues + 2; run += 1) await reapStaleVideos(config);

    expect((await load(video.id)).status).toBe("dispatched");
  });

  it("re-queues a dispatched video whose job is gone", async () => {
    const video = await dispatchedLongAgo();
    for (const job of await jobsFor(video.id)) await job.remove();

    const result = await reapStaleVideos(config);

    expect(result).toEqual({ requeued: 1, failed: 0 });
    expect((await load(video.id)).status).toBe("queued");
  });

  it("does not queue a second job for a video the dispatcher already queued", async () => {
    const video = await dispatchedLongAgo();

    await reapStaleVideos(config);
    await dispatchFairly();

    expect(await jobsFor(video.id)).toHaveLength(1);
  });
});
