import { env } from "@server/env";
import { dispatchFairly } from "@server/modules/internal/dispatcher";
import { reapStaleVideos } from "@server/modules/internal/reaper";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { transcodeQueue } from "@vidcastx/queue";
import { transcodeJobId } from "@vidcastx/queue/types";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

async function statusOf(videoId: string) {
  const [row] = await db.select({ status: videos.status }).from(videos).where(eq(videos.id, videoId));
  return row?.status;
}

describe("transcode retries (CFGM-05)", () => {
  it("queues jobs with TRANSCODE_MAX_ATTEMPTS and an exponential TRANSCODE_RETRY_BASE_SECONDS backoff", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "queued", uploaderId: owner.userId });

    await dispatchFairly();

    const job = await transcodeQueue.getJob(transcodeJobId(video.id, 0));
    expect(job?.opts.attempts).toBe(env.TRANSCODE_MAX_ATTEMPTS);
    expect(job?.opts.backoff).toEqual({ type: "exponential", delay: env.TRANSCODE_RETRY_BASE_SECONDS * 1000 });
  });

  it("defaults to 3 attempts, the first retry 30 seconds later", () => {
    expect(env.TRANSCODE_MAX_ATTEMPTS).toBe(3);
    expect(env.TRANSCODE_RETRY_BASE_SECONDS).toBe(30);
  });

  it("leaves a processing video whose job waits out a retry delay to BullMQ, not the reaper", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, {
      status: "processing",
      updatedAt: new Date(Date.now() - 2 * 60 * 60_000),
    });
    await transcodeQueue.add(
      "process-video",
      { videoId: video.id, orgId: owner.orgId, userId: null, s3InputKey: video.masterAccessUrl ?? "" },
      { jobId: transcodeJobId(video.id, 0), delay: 60 * 60_000 },
    );

    const result = await reapStaleVideos({ timeoutMs: 60 * 60_000, maxRequeues: 2 });

    expect(result).toEqual({ requeued: 0, failed: 0 });
    expect(await statusOf(video.id)).toBe("processing");
  });
});
