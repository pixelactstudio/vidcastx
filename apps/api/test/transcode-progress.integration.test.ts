import { describe, expect, it } from "vitest";

import { transcodeQueue } from "@vidcastx/queue";
import { transcodeJobId } from "@vidcastx/queue/types";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

/** A job as the dispatcher queues it, with the progress a worker reported on it. */
async function jobWithProgress(video: { id: string; orgId: string }, progress: number) {
  const job = await transcodeQueue.add(
    "process-video",
    { videoId: video.id, orgId: video.orgId, userId: null, s3InputKey: `raw/${video.orgId}/${video.id}.mp4` },
    { jobId: transcodeJobId(video.id, 0) },
  );
  await job.updateProgress(progress);
}

describe("GET /v1/videos/:id progress (TX-19)", () => {
  it("reports how far a processing video's transcode is", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "processing" });
    await jobWithProgress(video, 42);

    const { data } = await api.v1.videos({ id: video.id }).get({ headers: owner.headers });

    expect(data?.progress).toBe(42);
  });

  it("is null while the worker has not reported any", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "processing" });

    const { data } = await api.v1.videos({ id: video.id }).get({ headers: owner.headers });

    expect(data?.progress).toBeNull();
  });

  it("is null once the video is not processing", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "ready" });
    await jobWithProgress(video, 100);

    const { data } = await api.v1.videos({ id: video.id }).get({ headers: owner.headers });

    expect(data?.progress).toBeNull();
  });
});
