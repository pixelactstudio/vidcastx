import { describe, expect, it } from "vitest";

import { insertAsset, insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession, createSessionWithoutOrg } from "./helpers/auth";

useTestApp();

describe("GET /api/v1/videos", () => {
  it("rejects anonymous requests", async () => {
    const { status } = await api.v1.videos.get({ query: {} });
    expect(status).toBe(401);
  });

  it("requires an active organization", async () => {
    const { headers } = await createSessionWithoutOrg();
    const { status } = await api.v1.videos.get({ query: {}, headers });
    expect(status).toBe(400);
  });

  it("returns an empty first page for a new org", async () => {
    const { headers } = await createSession();
    const { data, status } = await api.v1.videos.get({ query: {}, headers });
    expect(status).toBe(200);
    expect(data).toEqual({ page: 1, limit: 10, total: 0, videos: [] });
  });
});

const INTERNAL_FIELDS = ["orgId", "uploaderId", "errorReason", "masterAccessUrl", "metadata", "frameCount"];

function expectNoInternalFields(video: object | undefined): void {
  expect(video).toBeDefined();
  for (const field of INTERNAL_FIELDS) expect(Object.keys(video ?? {})).not.toContain(field);
}

describe("GET /api/v1/videos/:id", () => {
  it("returns the video with signed asset URLs and no internal fields", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId, { status: "ready", title: "Launch" });
    await insertAsset(video.id, "hls_playlist", `processed/${session.orgId}/${video.id}/master.m3u8`);
    await insertAsset(video.id, "thumbnail", `thumbnails/${session.orgId}/${video.id}.jpg`);

    const { data, status } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(status).toBe(200);
    expect(data?.id).toBe(video.id);
    expect(data?.title).toBe("Launch");
    expect(data?.playbackUrl).toBe(`http://localhost:4001/api/v1/playback/${video.playbackId}/master.m3u8`);
    expect(data?.thumbnailUrl).toBe(`https://storage.test/thumbnails/${session.orgId}/${video.id}.jpg?signed=1`);
    expect(data?.previewUrl).toBeNull();
    expect(data?.failureReason).toBeNull();
    expectNoInternalFields(data ?? undefined);
  });

  it("hides another organization's video", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const video = await insertVideo(owner.orgId);

    const { status } = await api.v1.videos({ id: video.id }).get({ headers: stranger.headers });
    expect(status).toBe(404);
  });
});

describe("response allowlist", () => {
  it("keeps internal fields out of list and create responses", async () => {
    const session = await createSession();
    const failed = await insertVideo(session.orgId, { errorReason: "boom", status: "failed" });
    // Hit the item route first: shared response schemas once broke other routes after first use.
    const { status: itemStatus } = await api.v1.videos({ id: failed.id }).get({ headers: session.headers });
    expect(itemStatus).toBe(200);

    const { data: list } = await api.v1.videos.get({ query: {}, headers: session.headers });
    expect(list?.videos).toHaveLength(1);
    expectNoInternalFields(list?.videos[0]);
    expect(list?.videos[0]?.failureReason).toBe("Processing failed");

    const { data: created } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4" },
      { headers: session.headers },
    );
    expectNoInternalFields(created?.data);
  });
});

describe("POST /api/v1/videos", () => {
  it("creates a draft with title, description, folder and visibility", async () => {
    const session = await createSession({ role: "member" });
    const folder = await insertFolder(session.orgId);

    const { data, status } = await api.v1.videos.post(
      {
        filename: "launch.mp4",
        contentType: "video/mp4",
        title: "Launch day",
        description: "Keynote",
        folderId: folder.id,
        visibility: "public",
      },
      { headers: session.headers },
    );
    expect(status).toBe(200);
    expect(data?.data).toMatchObject({
      title: "Launch day",
      description: "Keynote",
      folderId: folder.id,
      visibility: "public",
      status: "draft",
    });
  });

  it("rejects a folder from another organization", async () => {
    const session = await createSession();
    const other = await createSession();
    const foreign = await insertFolder(other.orgId);

    const { status } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4", folderId: foreign.id },
      { headers: session.headers },
    );
    expect(status).toBe(400);
  });

  it("rejects a non-video content type", async () => {
    const session = await createSession();
    const { status } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "text/plain" },
      { headers: session.headers },
    );
    expect(status).toBe(400);
  });

  it.each(["payload.php", "no-extension", "clip.mp4/../../etc", "clip."])(
    "rejects the filename %p",
    async (filename) => {
      const session = await createSession();
      const { status } = await api.v1.videos.post({ filename, contentType: "video/mp4" }, { headers: session.headers });
      expect(status).toBe(400);
    },
  );

  it("normalises an allowed extension into the upload key", async () => {
    const session = await createSession();
    const { data } = await api.v1.videos.post(
      { filename: "Holiday.Final.MOV", contentType: "video/quicktime" },
      { headers: session.headers },
    );
    const id = data?.data.id ?? "";

    const { data: upload } = await api.v1
      .videos({ id })
      .multipart.init.post({ contentType: "video/quicktime" }, { headers: session.headers });
    expect(upload?.key).toBe(`raw/${session.orgId}/${id}.mov`);
  });
});

describe("PATCH /api/v1/videos/:id", () => {
  it("moves a video into a folder of the same organization", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);
    const folder = await insertFolder(session.orgId);

    const { status } = await api.v1
      .videos({ id: video.id })
      .patch({ folderId: folder.id }, { headers: session.headers });
    expect(status).toBe(200);
    const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(data?.folderId).toBe(folder.id);
  });

  it("rejects a folder from another organization", async () => {
    const session = await createSession();
    const other = await createSession();
    const video = await insertVideo(session.orgId);
    const foreign = await insertFolder(other.orgId);

    const { status } = await api.v1
      .videos({ id: video.id })
      .patch({ folderId: foreign.id }, { headers: session.headers });
    expect(status).toBe(400);
    const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(data?.folderId).toBeNull();
  });
});

describe("externalId and passthrough", () => {
  const PASSTHROUGH = '{"orderId":42,"note":"  keep  my spacing "}';

  it("stores both on create and returns them untouched", async () => {
    const session = await createSession();
    const { data, status } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4", externalId: "course-7/lesson-3", passthrough: PASSTHROUGH },
      { headers: session.headers },
    );
    expect(status).toBe(200);
    expect(data?.data.externalId).toBe("course-7/lesson-3");
    expect(data?.data.passthrough).toBe(PASSTHROUGH);

    const { data: read } = await api.v1.videos({ id: data?.data.id ?? "" }).get({ headers: session.headers });
    expect(read?.externalId).toBe("course-7/lesson-3");
    expect(read?.passthrough).toBe(PASSTHROUGH);
  });

  it("defaults both to null", async () => {
    const session = await createSession();
    const { data } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4" },
      { headers: session.headers },
    );
    expect(data?.data.externalId).toBeNull();
    expect(data?.data.passthrough).toBeNull();
  });

  it("changes and clears both on update", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { externalId: "old", passthrough: "old data" });

    await api.v1
      .videos({ id: video.id })
      .patch({ externalId: "user-99", passthrough: PASSTHROUGH }, { headers: session.headers });
    const { data: changed } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(changed?.externalId).toBe("user-99");
    expect(changed?.passthrough).toBe(PASSTHROUGH);

    await api.v1.videos({ id: video.id }).patch({ externalId: null, passthrough: null }, { headers: session.headers });
    const { data: cleared } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(cleared?.externalId).toBeNull();
    expect(cleared?.passthrough).toBeNull();
  });

  it("accepts an externalId of 128 characters and a passthrough of 1,000", async () => {
    const session = await createSession();
    const { status } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4", externalId: "x".repeat(128), passthrough: "p".repeat(1000) },
      { headers: session.headers },
    );
    expect(status).toBe(200);
  });

  it("rejects an externalId over 128 characters", async () => {
    const session = await createSession();
    const { status } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4", externalId: "x".repeat(129) },
      { headers: session.headers },
    );
    expect(status).toBe(400);
  });

  it("rejects a passthrough over 1,000 characters on create and update", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId);
    const tooLong = "p".repeat(1001);

    const created = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4", passthrough: tooLong },
      { headers: session.headers },
    );
    expect(created.status).toBe(400);
    const updated = await api.v1.videos({ id: video.id }).patch({ passthrough: tooLong }, { headers: session.headers });
    expect(updated.status).toBe(400);
  });

  it("appears in the list response", async () => {
    const session = await createSession();
    await insertVideo(session.orgId, { externalId: "ext-1", passthrough: "pt" });
    const { data } = await api.v1.videos.get({ query: {}, headers: session.headers });
    expect(data?.videos[0]).toMatchObject({ externalId: "ext-1", passthrough: "pt" });
  });
});
