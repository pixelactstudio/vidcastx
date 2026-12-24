import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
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
    expect(data).toEqual({ page: 1, limit: 10, total: 0, storedBytes: 0, nextCursor: null, videos: [] });
  });
});

const INTERNAL_FIELDS = ["orgId", "uploaderId", "errorReason", "masterAccessUrl", "frameCount"];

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

    // The key stays on the server (KNOWN-03): read it from the row.
    const [row] = await db.select({ key: videos.masterAccessUrl }).from(videos).where(eq(videos.id, id));
    expect(row?.key).toBe(`raw/${session.orgId}/${id}.mov`);
  });
});

describe("PATCH /api/v1/videos/:id", () => {
  it("answers 400, not 500, for an empty body", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId);

    const { status } = await api.v1.videos({ id: video.id }).patch({}, { headers: session.headers });
    expect(status).toBe(400);
  });

  it("applies the create limits to the title and description", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { title: "Kept" });
    const item = api.v1.videos({ id: video.id });

    expect((await item.patch({ title: "" }, { headers: session.headers })).status).toBe(400);
    expect((await item.patch({ title: "x".repeat(201) }, { headers: session.headers })).status).toBe(400);
    expect((await item.patch({ description: "x".repeat(5001) }, { headers: session.headers })).status).toBe(400);
    expect((await item.get({ headers: session.headers })).data?.title).toBe("Kept");
    expect((await item.patch({ title: "x".repeat(200) }, { headers: session.headers })).status).toBe(200);
  });

  it("sets publishedAt when a video is made public and clears it when it turns private", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId);
    const item = api.v1.videos({ id: video.id });

    await item.patch({ visibility: "public" }, { headers: session.headers });
    const published = (await item.get({ headers: session.headers })).data?.publishedAt;
    expect(published).not.toBeNull();
    expect(published).toBeDefined();
    await item.patch({ visibility: "public" }, { headers: session.headers });
    expect((await item.get({ headers: session.headers })).data?.publishedAt).toEqual(published);

    await item.patch({ visibility: "private" }, { headers: session.headers });
    expect((await item.get({ headers: session.headers })).data?.publishedAt).toBeNull();
  });

  it("moves a video into a folder of the same organization", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId, { uploaderId: session.userId });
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

const at = (iso: string) => new Date(iso);

describe("GET /api/v1/videos filters", () => {
  it("filters by status", async () => {
    const session = await createSession();
    const ready = await insertVideo(session.orgId, { status: "ready" });
    await insertVideo(session.orgId, { status: "draft" });
    await insertVideo(session.orgId, { status: "failed" });

    const { data, status } = await api.v1.videos.get({ query: { status: "ready" }, headers: session.headers });
    expect(status).toBe(200);
    expect(data?.videos.map((v) => v.id)).toEqual([ready.id]);
    expect(data?.total).toBe(1);
  });

  it("rejects an unknown status", async () => {
    const session = await createSession();
    const { status } = await api.v1.videos.get({
      query: { status: "exploded" },
      headers: session.headers,
    });
    expect(status).toBe(400);
  });

  it("filters by folderId", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);
    const inFolder = await insertVideo(session.orgId, { folderId: folder.id });
    await insertVideo(session.orgId);

    const { data } = await api.v1.videos.get({ query: { folderId: folder.id }, headers: session.headers });
    expect(data?.videos.map((v) => v.id)).toEqual([inFolder.id]);
  });

  it("filters by externalId, which need not be unique", async () => {
    const session = await createSession();
    const other = await createSession();
    const first = await insertVideo(session.orgId, { externalId: "user-7", createdAt: at("2026-01-01T00:00:00Z") });
    const second = await insertVideo(session.orgId, { externalId: "user-7", createdAt: at("2026-01-02T00:00:00Z") });
    await insertVideo(session.orgId, { externalId: "user-8" });
    await insertVideo(other.orgId, { externalId: "user-7" });

    const { data } = await api.v1.videos.get({ query: { externalId: "user-7" }, headers: session.headers });
    expect(data?.videos.map((v) => v.id)).toEqual([second.id, first.id]);
    expect(data?.total).toBe(2);
  });

  it("filters by createdAfter and createdBefore, both exclusive", async () => {
    const session = await createSession();
    await insertVideo(session.orgId, { createdAt: at("2026-03-01T00:00:00Z") });
    const march2 = await insertVideo(session.orgId, { createdAt: at("2026-03-02T00:00:00Z") });
    const march3 = await insertVideo(session.orgId, { createdAt: at("2026-03-03T00:00:00Z") });
    await insertVideo(session.orgId, { createdAt: at("2026-03-04T00:00:00Z") });

    const { data: after } = await api.v1.videos.get({
      query: { createdAfter: "2026-03-02T00:00:00Z" },
      headers: session.headers,
    });
    expect(after?.total).toBe(2);
    expect(after?.videos.map((v) => v.id)).not.toContain(march2.id);

    const { data: between } = await api.v1.videos.get({
      query: { createdAfter: "2026-03-01T00:00:00Z", createdBefore: "2026-03-04T00:00:00Z" },
      headers: session.headers,
    });
    expect(between?.videos.map((v) => v.id)).toEqual([march3.id, march2.id]);
  });

  it("rejects a date that is not ISO 8601", async () => {
    const session = await createSession();
    const { status } = await api.v1.videos.get({ query: { createdAfter: "yesterday" }, headers: session.headers });
    expect(status).toBe(400);
  });

  it("combines filters", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);
    const match = await insertVideo(session.orgId, { folderId: folder.id, status: "ready", externalId: "a" });
    await insertVideo(session.orgId, { folderId: folder.id, status: "draft", externalId: "a" });
    await insertVideo(session.orgId, { status: "ready", externalId: "a" });

    const { data } = await api.v1.videos.get({
      query: { folderId: folder.id, status: "ready", externalId: "a" },
      headers: session.headers,
    });
    expect(data?.videos.map((v) => v.id)).toEqual([match.id]);
  });
});

/** Seven videos, newest first: v7 … v1. v4a and v4b share a creation time. */
async function seedLibrary(orgId: string) {
  const make = async (id: string, iso: string) =>
    insertVideo(orgId, { id, createdAt: new Date(iso), externalId: "seed" });
  await make("vid_seed1", "2026-05-01T00:00:00.000Z");
  await make("vid_seed2", "2026-05-02T00:00:00.000Z");
  await make("vid_seed3", "2026-05-03T00:00:00.000Z");
  await make("vid_seed4a", "2026-05-04T00:00:00.000Z");
  await make("vid_seed4b", "2026-05-04T00:00:00.000Z");
  await make("vid_seed5", "2026-05-05T00:00:00.000Z");
  await make("vid_seed6", "2026-05-06T00:00:00.000Z");
}

describe("GET /api/v1/videos cursor pagination", () => {
  const NEWEST_FIRST = ["vid_seed6", "vid_seed5", "vid_seed4b", "vid_seed4a", "vid_seed3", "vid_seed2", "vid_seed1"];

  it("walks every video exactly once over several pages", async () => {
    const session = await createSession();
    await seedLibrary(session.orgId);

    const pages: string[][] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 10; i++) {
      const { data, status } = await api.v1.videos.get({ query: { limit: 2, cursor }, headers: session.headers });
      expect(status).toBe(200);
      pages.push(data?.videos.map((v) => v.id) ?? []);
      if (!data?.nextCursor) break;
      cursor = data.nextCursor;
    }

    expect(pages).toEqual([
      ["vid_seed6", "vid_seed5"],
      ["vid_seed4b", "vid_seed4a"],
      ["vid_seed3", "vid_seed2"],
      ["vid_seed1"],
    ]);
  });

  it("returns no nextCursor on the last page", async () => {
    const session = await createSession();
    await seedLibrary(session.orgId);
    const { data } = await api.v1.videos.get({ query: { limit: 7 }, headers: session.headers });
    expect(data?.videos.map((v) => v.id)).toEqual(NEWEST_FIRST);
    expect(data?.nextCursor).toBeNull();
  });

  it("keeps filters across pages", async () => {
    const session = await createSession();
    await seedLibrary(session.orgId);
    await insertVideo(session.orgId, { createdAt: new Date("2026-05-03T12:00:00.000Z"), externalId: "other" });

    const first = await api.v1.videos.get({ query: { limit: 3, externalId: "seed" }, headers: session.headers });
    const second = await api.v1.videos.get({
      query: { limit: 3, externalId: "seed", cursor: first.data?.nextCursor ?? undefined },
      headers: session.headers,
    });
    expect(second.data?.videos.map((v) => v.id)).toEqual(["vid_seed4a", "vid_seed3", "vid_seed2"]);
  });

  it("keeps page-based paging working", async () => {
    const session = await createSession();
    await seedLibrary(session.orgId);
    const { data } = await api.v1.videos.get({ query: { page: 2, limit: 3 }, headers: session.headers });
    expect(data?.page).toBe(2);
    expect(data?.total).toBe(7);
    expect(data?.videos.map((v) => v.id)).toEqual(["vid_seed4a", "vid_seed3", "vid_seed2"]);
  });

  it("rejects a cursor it did not issue", async () => {
    const session = await createSession();
    const { status } = await api.v1.videos.get({ query: { cursor: "not-a-cursor" }, headers: session.headers });
    expect(status).toBe(400);
  });
});

// API-18: a public video's poster and hover clip are stable API routes that never expire, not presigned bucket URLs.
describe("still image URLs", () => {
  it("gives a public video its playback routes and a private one short-lived storage URLs", async () => {
    const session = await createSession();
    const shown = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    const hidden = await insertVideo(session.orgId, { status: "ready", visibility: "private" });
    for (const video of [shown, hidden]) {
      await insertAsset(video.id, "thumbnail", `thumbnails/${session.orgId}/${video.id}.jpg`);
      await insertAsset(video.id, "preview_gif", `previews/${session.orgId}/${video.id}.webm`);
    }

    const { data: open } = await api.v1.videos({ id: shown.id }).get({ headers: session.headers });
    expect(open?.thumbnailUrl).toBe(`http://localhost:4001/api/v1/playback/${shown.playbackId}/thumbnail.jpg`);
    expect(open?.previewUrl).toBe(`http://localhost:4001/api/v1/playback/${shown.playbackId}/preview.webm`);

    const { data: closed } = await api.v1.videos({ id: hidden.id }).get({ headers: session.headers });
    expect(closed?.thumbnailUrl).toBe(`https://storage.test/thumbnails/${session.orgId}/${hidden.id}.jpg?signed=1`);

    const { data: browse } = await api.v1.folders.browse.get({ query: {}, headers: session.headers });
    const listed = new Map(browse?.videos.map((video) => [video.id, video.thumbnailUrl]));
    expect(listed.get(shown.id)).toBe(open?.thumbnailUrl);
    expect(listed.get(hidden.id)).toBe(closed?.thumbnailUrl);
  });
});
