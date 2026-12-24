import { dispatchFairly } from "@server/modules/internal/dispatcher";
import { signM2MToken } from "@server/modules/internal/token";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { transcodeQueue } from "@vidcastx/queue";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

const { storage } = useTestApp();

/** Signed directly: the token endpoint is rate-limited per IP. */
async function worker() {
  return { headers: { authorization: `Bearer ${await signM2MToken("worker-transcoder")}` } };
}

async function load(videoId: string) {
  const [row] = await db.select().from(videos).where(eq(videos.id, videoId));
  return row;
}

/** Transcode jobs on the real BullMQ queue (no worker runs in tests) for one video. */
async function jobsFor(videoId: string) {
  const jobs = await transcodeQueue.getJobs(["waiting", "delayed", "prioritized", "active", "failed"]);
  return jobs.filter((job) => job.data.videoId === videoId);
}

/** A queued video of a new organization, dispatched onto BullMQ. */
async function dispatched() {
  const owner = await createSession();
  const video = await insertVideo(owner.orgId, { status: "queued", uploaderId: owner.userId });
  await dispatchFairly();
  expect((await load(video.id))?.status).toBe("dispatched");
  expect(await jobsFor(video.id)).toHaveLength(1);
  return { owner, video };
}

/** What a worker writes for a video (see workers/transcoder/src/process-job.ts). */
function outputKeys(orgId: string, videoId: string): string[] {
  return [
    `processed/${orgId}/${videoId}/master.m3u8`,
    `processed/${orgId}/${videoId}/720p/seg-001.ts`,
    `thumbnails/${orgId}/${videoId}.jpg`,
    `previews/${orgId}/${videoId}.webm`,
    `audio/${orgId}/${videoId}.mp3`,
    `storyboards/${orgId}/${videoId}/storyboard.vtt`,
  ];
}

describe("trashing a video stops its transcode (TX-14)", () => {
  it("drops the waiting job, refuses the worker's reports and transcodes again once restored", async () => {
    const { owner, video } = await dispatched();

    await api.v1.videos({ id: video.id }).delete(undefined, { headers: owner.headers });

    expect((await load(video.id))?.status).toBe("queued");
    expect(await jobsFor(video.id)).toHaveLength(0);
    const report = await api.internal.videos({ id: video.id }).status.patch({ status: "processing" }, await worker());
    expect(report.status).toBe(409);
    await dispatchFairly();
    expect((await load(video.id))?.status).toBe("queued");

    await api.v1.videos({ id: video.id }).restore.post(undefined, { headers: owner.headers });
    await dispatchFairly();

    expect((await load(video.id))?.status).toBe("dispatched");
    expect(await jobsFor(video.id)).toHaveLength(1);
  });
});

describe("deleting a video stops its transcode (TX-14, API-15)", () => {
  it("removes the job still waiting in the queue", async () => {
    const { owner, video } = await dispatched();

    const { status } = await api.v1.videos({ id: video.id }).permanent.delete(undefined, { headers: owner.headers });

    expect(status).toBe(200);
    expect(await jobsFor(video.id)).toHaveLength(0);
  });

  it("removes what a running worker uploads after the delete, once it reports in", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "processing" });
    const other = await insertVideo(owner.orgId, { status: "ready" });
    for (const key of outputKeys(owner.orgId, other.id)) storage().objects.add(key);

    await api.v1.videos({ id: video.id }).permanent.delete(undefined, { headers: owner.headers });
    // The worker did not know: it uploads its output, then reports.
    for (const key of outputKeys(owner.orgId, video.id)) storage().objects.add(key);
    const report = await api.internal
      .videos({ id: video.id })
      .status.patch(
        { status: "ready", playbackKey: `processed/${owner.orgId}/${video.id}/master.m3u8` },
        await worker(),
      );

    expect(report.status).toBe(404);
    for (const key of outputKeys(owner.orgId, video.id)) expect(storage().objects.has(key)).toBe(false);
    for (const key of outputKeys(owner.orgId, other.id)) expect(storage().objects.has(key)).toBe(true);
  });

  it("leaves storage alone when a report names a video that was never deleted mid-transcode", async () => {
    const owner = await createSession();
    const keys = outputKeys(owner.orgId, "vid_neverexisted");
    for (const key of keys) storage().objects.add(key);

    const report = await api.internal
      .videos({ id: "vid_neverexisted" })
      .status.patch({ status: "ready" }, await worker());

    expect(report.status).toBe(404);
    for (const key of keys) expect(storage().objects.has(key)).toBe(true);
  });
});
