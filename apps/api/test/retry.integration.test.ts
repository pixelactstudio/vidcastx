import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

const { storage } = useTestApp();

/** A failed video whose raw source is still in storage. */
async function failedWithSource(orgId: string, overrides: Parameters<typeof insertVideo>[1] = {}) {
  const video = await insertVideo(orgId, {
    status: "failed",
    errorReason: "ffmpeg exited 1",
    requeueCount: 2,
    ...overrides,
  });
  if (video.masterAccessUrl) storage().objects.add(video.masterAccessUrl);
  return video;
}

async function load(videoId: string) {
  const [row] = await db.select().from(videos).where(eq(videos.id, videoId));
  if (!row) throw new Error(`video ${videoId} vanished`);
  return row;
}

describe("POST /v1/videos/:id/retry (TX-06)", () => {
  it("queues a failed video again from its kept source", async () => {
    const owner = await createSession();
    const video = await failedWithSource(owner.orgId);

    const { data, status } = await api.v1.videos({ id: video.id }).retry.post(undefined, { headers: owner.headers });

    expect(status).toBe(200);
    expect(data).toEqual({ status: "queued", videoId: video.id });
    const row = await load(video.id);
    expect(row.status).toBe("queued");
    expect(row.errorReason).toBeNull();
    expect(row.requeueCount).toBe(0);
    const { data: read } = await api.v1.videos({ id: video.id }).get({ headers: owner.headers });
    expect(read?.failureReason).toBeNull();
  });

  it("lets the member who uploaded the video retry it", async () => {
    const member = await createSession({ role: "member" });
    const video = await failedWithSource(member.orgId, { uploaderId: member.userId });

    const { status } = await api.v1.videos({ id: video.id }).retry.post(undefined, { headers: member.headers });

    expect(status).toBe(200);
  });

  it("refuses a member who did not upload it", async () => {
    const member = await createSession({ role: "member" });
    const video = await failedWithSource(member.orgId);

    const { status } = await api.v1.videos({ id: video.id }).retry.post(undefined, { headers: member.headers });

    expect(status).toBe(403);
    expect((await load(video.id)).status).toBe("failed");
  });

  it.each(["draft", "queued", "processing", "ready"] as const)("refuses a %s video with 409", async (current) => {
    const owner = await createSession();
    const video = await failedWithSource(owner.orgId, { status: current, errorReason: null });

    const { status } = await api.v1.videos({ id: video.id }).retry.post(undefined, { headers: owner.headers });

    expect(status).toBe(409);
    expect((await load(video.id)).status).toBe(current);
  });

  it("refuses a video whose upload was aborted: there is no source to transcode", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "failed", errorReason: "Upload aborted" });

    const { status } = await api.v1.videos({ id: video.id }).retry.post(undefined, { headers: owner.headers });

    expect(status).toBe(409);
  });

  it("refuses a failed video whose source is no longer stored", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "failed", errorReason: "ffmpeg exited 1" });

    const { status } = await api.v1.videos({ id: video.id }).retry.post(undefined, { headers: owner.headers });

    expect(status).toBe(409);
    expect((await load(video.id)).status).toBe("failed");
  });

  it("refuses a video in the trash", async () => {
    const owner = await createSession();
    const video = await failedWithSource(owner.orgId, { deletedAt: new Date() });

    const { status } = await api.v1.videos({ id: video.id }).retry.post(undefined, { headers: owner.headers });

    expect(status).toBe(409);
  });
});
