import { randomBytes } from "node:crypto";
import { app } from "@server/app";
import { s3ObjectStorage, setObjectStorage } from "@server/lib/object-storage";
import { purgeExpiredTrash } from "@server/modules/v1/videos/trash";
import { beforeEach, describe, expect, it } from "vitest";

import { getObjectBytes, getObjectText, objectExists, putObject } from "@vidcastx/storage";
import { daysAgo, insertAsset, insertVideo, resetDatabase } from "@vidcastx/testing/fixtures";

import { api } from "./helpers/app";
import { createSession } from "./helpers/auth";

/** These tests run the API against the real MinIO bucket of this file, not the in-memory fake. */
beforeEach(async () => {
  await resetDatabase();
  setObjectStorage(s3ObjectStorage);
});

const PLAYBACK = "http://localhost:4001/api/v1/playback";

const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=842x480
0_playlist.m3u8
`;
const RENDITION = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXTINF:6.000000,
0_segment000.ts
#EXT-X-ENDLIST
`;

describe("uploading a video from the browser", () => {
  it("goes draft → signed part URLs → complete → queued, against real storage", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);
    const upload = api.v1.videos({ id: video.id }).multipart;
    const bytes = randomBytes(4096);

    const { data: init } = await upload.init.post({ contentType: "video/mp4" }, { headers: session.headers });
    const uploadId = init?.uploadId ?? "";
    const key = `raw/${session.orgId}/${video.id}.mp4`;
    const { data: signed } = await upload["sign-part"].get({
      query: { uploadId, partNumber: 1 },
      headers: session.headers,
    });
    expect(signed?.headers).toEqual({ "Content-Type": "video/mp4" });
    const put = await fetch(signed?.url ?? "", { method: "PUT", headers: signed?.headers, body: bytes });
    const etag = put.headers.get("etag") ?? "";
    const { data: listed } = await upload["list-parts"].get({ query: { uploadId }, headers: session.headers });
    const { status } = await upload.complete.post(
      { uploadId, parts: [{ ETag: etag, PartNumber: 1 }] },
      { headers: session.headers },
    );

    expect(init).toEqual({ uploadId: expect.any(String) });
    expect(put.status).toBe(200);
    expect(listed).toEqual([{ PartNumber: 1, ETag: etag, Size: 4096 }]);
    expect(status).toBe(200);
    expect((await api.v1.videos({ id: video.id }).get({ headers: session.headers })).data?.status).toBe("queued");
    expect(await getObjectBytes(key)).toEqual(new Uint8Array(bytes));
  });

  it("keeps the draft when completing without having uploaded anything", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);
    const upload = api.v1.videos({ id: video.id }).multipart;
    const { data: init } = await upload.init.post({ contentType: "video/mp4" }, { headers: session.headers });

    const { status } = await upload.complete.post(
      { uploadId: init?.uploadId ?? "", parts: [{ ETag: '"nope"', PartNumber: 1 }] },
      { headers: session.headers },
    );

    expect(status).toBeGreaterThanOrEqual(400);
    expect((await api.v1.videos({ id: video.id }).get({ headers: session.headers })).data?.status).toBe("draft");
  });

  it("discards the uploaded parts when the upload is aborted", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);
    const upload = api.v1.videos({ id: video.id }).multipart;
    const { data: init } = await upload.init.post({ contentType: "video/mp4" }, { headers: session.headers });
    const uploadId = init?.uploadId ?? "";

    const { status } = await upload.abort.delete({ uploadId }, { headers: session.headers });

    expect(status).toBe(200);
    expect(await objectExists(`raw/${session.orgId}/${video.id}.mp4`)).toBe(false);
    const after = await upload["list-parts"].get({ query: { uploadId }, headers: session.headers });
    expect(after.status).toBeGreaterThanOrEqual(400);
  });
});

async function seedReadyVideo() {
  const session = await createSession();
  const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
  const dir = `processed/${session.orgId}/${video.id}`;
  await putObject(`${dir}/master.m3u8`, MASTER, "application/vnd.apple.mpegurl");
  await putObject(`${dir}/0_playlist.m3u8`, RENDITION, "application/vnd.apple.mpegurl");
  await putObject(`${dir}/0_segment000.ts`, "segment-bytes", "video/mp2t");
  await putObject(`thumbnails/${session.orgId}/${video.id}.jpg`, "jpeg-bytes", "image/jpeg");
  await insertAsset(video.id, "hls_playlist", `${dir}/master.m3u8`);
  await insertAsset(video.id, "thumbnail", `thumbnails/${session.orgId}/${video.id}.jpg`);
  return { video, dir };
}

describe("watching a transcoded video", () => {
  it("serves the master playlist through the API and the segments from the bucket", async () => {
    const { video } = await seedReadyVideo();

    const master = await app.handle(new Request(`${PLAYBACK}/${video.playbackId}/master.m3u8`));
    expect(master.status).toBe(200);
    const variantUrl = (await master.text()).split("\n").find((line) => line.endsWith("0_playlist.m3u8")) ?? "";
    expect(variantUrl).toBe(`${PLAYBACK}/${video.playbackId}/0_playlist.m3u8`);

    const media = await app.handle(new Request(variantUrl));
    const segmentUrl = (await media.text()).split("\n").find((line) => line.includes("0_segment000.ts")) ?? "";
    const segment = await fetch(segmentUrl);
    expect(segment.status).toBe(200);
    expect(await segment.text()).toBe("segment-bytes");
  });

  it("redirects the poster to a URL that downloads it from the bucket", async () => {
    const { video } = await seedReadyVideo();

    const response = await app.handle(new Request(`${PLAYBACK}/${video.playbackId}/thumbnail.jpg`));

    expect(response.status).toBe(302);
    const poster = await fetch(response.headers.get("location") ?? "");
    expect(await poster.text()).toBe("jpeg-bytes");
  });
});

describe("removing a video", () => {
  it("deletes its files from the bucket when the trash is purged", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", deletedAt: daysAgo(31) });
    const dir = `processed/${session.orgId}/${video.id}`;
    const raw = `raw/${session.orgId}/${video.id}.mp4`;
    const neighbour = `processed/${session.orgId}/other-video/master.m3u8`;
    for (const key of [raw, `${dir}/master.m3u8`, `${dir}/720p/seg-0.ts`, neighbour]) {
      await putObject(key, "x", "application/octet-stream");
    }
    await insertAsset(video.id, "hls_playlist", `${dir}/master.m3u8`);

    expect(await purgeExpiredTrash(new Date())).toBe(1);

    expect(await objectExists(raw)).toBe(false);
    expect(await objectExists(`${dir}/master.m3u8`)).toBe(false);
    expect(await objectExists(`${dir}/720p/seg-0.ts`)).toBe(false);
    expect(await getObjectText(neighbour)).toBe("x");
  });
});
