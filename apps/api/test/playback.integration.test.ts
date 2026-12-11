import { app } from "@server/app";
import { playbackSettings } from "@server/modules/v1/playback/settings";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { describe, expect, it } from "vitest";

import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import type { FakeObjectStorage } from "./helpers/fake-storage";
import { api, useTestApp } from "./helpers/app";
import { createOrganization, createSession } from "./helpers/auth";

const { storage } = useTestApp();

const API = "http://localhost:4001/api/v1/playback";

// Realistic transcoder output (`ffmpeg … -master_pl_name master.m3u8 … %v_playlist.m3u8`).
const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"
0_playlist.m3u8

#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=842x480,CODECS="avc1.64001e,mp4a.40.2"
1_playlist.m3u8
`;

function rendition(index: number): string {
  return `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:6.000000,
${String(index)}_segment000.ts
#EXTINF:6.000000,
${String(index)}_segment001.ts
#EXTINF:2.500000,
${String(index)}_segment002.ts
#EXT-X-ENDLIST
`;
}

interface SeedOptions {
  visibility?: "public" | "private";
  status?: "ready" | "processing";
  deletedAt?: Date | null;
}

/** A transcoded video: DB row + assets + playlists in (fake) storage. */
async function seedVideo(fake: FakeObjectStorage, options: SeedOptions = {}) {
  const orgId = await createOrganization();
  const video = await insertVideo(orgId, {
    status: options.status ?? "ready",
    visibility: options.visibility ?? "public",
    deletedAt: options.deletedAt ?? null,
  });
  const dir = `processed/${orgId}/${video.id}`;
  await insertAsset(video.id, "hls_playlist", `${dir}/master.m3u8`);
  await insertAsset(video.id, "thumbnail", `thumbnails/${orgId}/${video.id}.jpg`);
  await insertAsset(video.id, "preview_gif", `previews/${orgId}/${video.id}.webm`);
  fake.putText(`${dir}/master.m3u8`, MASTER);
  fake.putText(`${dir}/0_playlist.m3u8`, rendition(0));
  fake.putText(`${dir}/1_playlist.m3u8`, rendition(1));
  return { video, dir, playbackId: video.playbackId };
}

function get(url: string, origin = "https://player.example"): Promise<Response> {
  return app.handle(new Request(url, { headers: { origin } }));
}

/** The URI lines (non-tag lines) of a playlist. */
function uriLines(playlist: string): string[] {
  return playlist.split("\n").filter((line) => line !== "" && !line.startsWith("#"));
}

describe("public playback", () => {
  it("walks master → rendition → presigned segment URLs", async () => {
    const { dir, playbackId } = await seedVideo(storage());

    const master = await get(`${API}/${playbackId}/master.m3u8`);
    expect(master.status).toBe(200);
    expect(master.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
    expect(master.headers.get("cache-control")).toBe("public, max-age=60");
    const masterBody = await master.text();
    expect(uriLines(masterBody)).toEqual([
      `${API}/${playbackId}/0_playlist.m3u8`,
      `${API}/${playbackId}/1_playlist.m3u8`,
    ]);
    expect(masterBody).toContain("#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080");

    const variantUrl = uriLines(masterBody)[1] ?? "";
    const media = await get(variantUrl);
    expect(media.status).toBe(200);
    expect(media.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
    expect(media.headers.get("cache-control")).toBe("private, max-age=60");
    const mediaBody = await media.text();
    expect(uriLines(mediaBody)).toEqual([
      `https://storage.test/${dir}/1_segment000.ts?signed=1&expires=7200`,
      `https://storage.test/${dir}/1_segment001.ts?signed=1&expires=7200`,
      `https://storage.test/${dir}/1_segment002.ts?signed=1&expires=7200`,
    ]);
    expect(mediaBody).toContain("#EXT-X-ENDLIST");
  });

  it("allows any origin, without credentials", async () => {
    const { playbackId } = await seedVideo(storage());
    const res = await get(`${API}/${playbackId}/master.m3u8`, "https://random-site.example");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("redirects thumbnail and preview to presigned URLs", async () => {
    const { video, playbackId } = await seedVideo(storage());
    const thumb = await get(`${API}/${playbackId}/thumbnail.jpg`);
    expect(thumb.status).toBe(302);
    expect(thumb.headers.get("location")).toBe(
      `https://storage.test/thumbnails/${video.orgId}/${video.id}.jpg?signed=1`,
    );

    const preview = await get(`${API}/${playbackId}/preview.webm`);
    expect(preview.status).toBe(302);
    expect(preview.headers.get("location")).toBe(
      `https://storage.test/previews/${video.orgId}/${video.id}.webm?signed=1`,
    );
  });

  it("404s for unknown, trashed and not-ready videos", async () => {
    const trashed = await seedVideo(storage(), { deletedAt: new Date() });
    const processing = await seedVideo(storage(), { status: "processing" });

    for (const playbackId of ["pb_doesnotexist", trashed.playbackId, processing.playbackId]) {
      expect((await get(`${API}/${playbackId}/master.m3u8`)).status).toBe(404);
      expect((await get(`${API}/${playbackId}/0_playlist.m3u8`)).status).toBe(404);
      expect((await get(`${API}/${playbackId}/thumbnail.jpg`)).status).toBe(404);
    }
  });

  it("404s for renditions that are missing or not plain playlist names", async () => {
    const { playbackId } = await seedVideo(storage());
    expect((await get(`${API}/${playbackId}/7_playlist.m3u8`)).status).toBe(404);
    expect((await get(`${API}/${playbackId}/0_segment000.ts`)).status).toBe(404);
    expect((await get(`${API}/${playbackId}/..%2F..%2Fsecret.m3u8`)).status).toBe(404);
  });

  it("does not need a session", async () => {
    const { playbackId } = await seedVideo(storage());
    const res = await app.handle(new Request(`${API}/${playbackId}/master.m3u8`));
    expect(res.status).toBe(200);
  });
});

describe("signed playback", () => {
  it("walks master → rendition with the token carried into variant URLs", async () => {
    const { dir, playbackId } = await seedVideo(storage(), { visibility: "private" });
    const { token } = await signPlaybackToken(playbackId, 600);

    const master = await get(`${API}/${playbackId}/master.m3u8?token=${token}`);
    expect(master.status).toBe(200);
    expect(master.headers.get("cache-control")).toBe("private, no-store");
    const variants = uriLines(await master.text());
    expect(variants).toEqual([
      `${API}/${playbackId}/0_playlist.m3u8?token=${token}`,
      `${API}/${playbackId}/1_playlist.m3u8?token=${token}`,
    ]);

    const media = await get(variants[0] ?? "");
    expect(media.status).toBe(200);
    expect(media.headers.get("cache-control")).toBe("private, no-store");
    // API-08: segment URLs never outlive the token (600 s here, not the 2 h segment lifetime). The seconds the
    // test took so far come off the token's remaining life.
    const segment = uriLines(await media.text())[0] ?? "";
    const match = new RegExp(`^https://storage\\.test/${dir}/0_segment000\\.ts\\?signed=1&expires=(\\d+)$`).exec(
      segment,
    );
    const expires = Number(match?.[1]);
    expect(expires).toBeGreaterThan(580);
    expect(expires).toBeLessThanOrEqual(600);
  });

  it("requires a token on every playback route", async () => {
    const { playbackId } = await seedVideo(storage(), { visibility: "private" });
    for (const file of ["master.m3u8", "0_playlist.m3u8", "thumbnail.jpg", "preview.webm"]) {
      expect((await get(`${API}/${playbackId}/${file}`)).status).toBe(401);
    }
  });

  it("rejects an expired token", async () => {
    const { playbackId } = await seedVideo(storage(), { visibility: "private" });
    const { token } = await signPlaybackToken(playbackId, 60, new Date(Date.now() - 3600 * 1000));
    expect((await get(`${API}/${playbackId}/master.m3u8?token=${token}`)).status).toBe(403);
    expect((await get(`${API}/${playbackId}/0_playlist.m3u8?token=${token}`)).status).toBe(403);
  });

  it("rejects a token minted for another playback ID", async () => {
    const target = await seedVideo(storage(), { visibility: "private" });
    const other = await seedVideo(storage(), { visibility: "private" });
    const { token } = await signPlaybackToken(other.playbackId, 600);
    expect((await get(`${API}/${target.playbackId}/master.m3u8?token=${token}`)).status).toBe(403);
    expect((await get(`${API}/${target.playbackId}/1_playlist.m3u8?token=${token}`)).status).toBe(403);
  });

  it("rejects a malformed token", async () => {
    const { playbackId } = await seedVideo(storage(), { visibility: "private" });
    expect((await get(`${API}/${playbackId}/master.m3u8?token=nope`)).status).toBe(403);
  });

  it("becomes public as soon as the video is made public", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "private" });
    await insertAsset(video.id, "hls_playlist", `processed/${session.orgId}/${video.id}/master.m3u8`);
    storage().putText(`processed/${session.orgId}/${video.id}/master.m3u8`, MASTER);
    expect((await get(`${API}/${video.playbackId}/master.m3u8`)).status).toBe(401);

    await api.v1.videos({ id: video.id }).patch({ visibility: "public" }, { headers: session.headers });
    expect((await get(`${API}/${video.playbackId}/master.m3u8`)).status).toBe(200);
  });
});

describe("POST /api/v1/videos/:id/playback-token", () => {
  it("lets any org member mint a token that plays the video", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const video = await insertVideo(owner.orgId, { status: "ready", visibility: "private" });
    await insertAsset(video.id, "hls_playlist", `processed/${owner.orgId}/${video.id}/master.m3u8`);
    storage().putText(`processed/${owner.orgId}/${video.id}/master.m3u8`, MASTER);

    const before = Date.now();
    const { data, status } = await api.v1
      .videos({ id: video.id })
      ["playback-token"].post({}, { headers: member.headers });
    expect(status).toBe(200);
    const expiresAt = new Date(data?.expiresAt ?? 0).getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + 3599 * 1000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 3601 * 1000);

    const res = await get(`${API}/${video.playbackId}/master.m3u8?token=${data?.token ?? ""}`);
    expect(res.status).toBe(200);
  });

  it("honours a custom TTL", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId);
    const { data } = await api.v1
      .videos({ id: video.id })
      ["playback-token"].post({ ttlSeconds: 120 }, { headers: session.headers });
    const expiresIn = new Date(data?.expiresAt ?? 0).getTime() - Date.now();
    expect(expiresIn).toBeGreaterThan(100 * 1000);
    expect(expiresIn).toBeLessThanOrEqual(121 * 1000);
  });

  it("follows the server's default and maximum token lifetimes", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId);
    const saved = { ...playbackSettings };
    playbackSettings.tokenDefaultTtlSeconds = 300;
    playbackSettings.tokenMaxTtlSeconds = 600;
    try {
      const token = api.v1.videos({ id: video.id })["playback-token"];
      const { data } = await token.post({}, { headers: session.headers });
      const expiresIn = new Date(data?.expiresAt ?? 0).getTime() - Date.now();
      expect(expiresIn).toBeGreaterThan(290 * 1000);
      expect(expiresIn).toBeLessThanOrEqual(301 * 1000);

      const { status } = await token.post({ ttlSeconds: 601 }, { headers: session.headers });
      expect(status).toBe(400);
    } finally {
      Object.assign(playbackSettings, saved);
    }
  });

  it("rejects anonymous callers and other organizations", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const video = await insertVideo(owner.orgId);
    expect((await api.v1.videos({ id: video.id })["playback-token"].post({})).status).toBe(401);
    const { status } = await api.v1.videos({ id: video.id })["playback-token"].post({}, { headers: stranger.headers });
    expect(status).toBe(404);
  });
});

describe("video responses", () => {
  it("expose the playback ID, policy and an API playback URL", async () => {
    const session = await createSession();
    const { playbackId } = await seedVideo(storage());
    const mine = await insertVideo(session.orgId, { status: "ready", visibility: "private" });
    await insertAsset(mine.id, "hls_playlist", `processed/${session.orgId}/${mine.id}/master.m3u8`);
    const draft = await insertVideo(session.orgId);
    expect(playbackId).toMatch(/^pb_/);

    const { data } = await api.v1.videos({ id: mine.id }).get({ headers: session.headers });
    expect(data?.playbackId).toBe(mine.playbackId);
    expect(data?.playbackPolicy).toBe("signed");
    expect(data?.playbackUrl).toBe(`${API}/${mine.playbackId}/master.m3u8`);

    const { data: list } = await api.v1.videos.get({ query: {}, headers: session.headers });
    const listedDraft = list?.videos.find((v) => v.id === draft.id);
    expect(listedDraft?.playbackPolicy).toBe("signed");
    expect(listedDraft?.playbackUrl).toBeNull();

    const { data: browse } = await api.v1.folders.browse.get({ query: {}, headers: session.headers });
    const browsed = browse?.videos.find((v) => v.id === mine.id);
    expect(browsed?.playbackId).toBe(mine.playbackId);
    expect(browsed?.playbackPolicy).toBe("signed");
    expect(browsed?.playbackUrl).toBe(`${API}/${mine.playbackId}/master.m3u8`);
  });

  it("gives every new draft a distinct playback ID and a policy that follows visibility", async () => {
    const session = await createSession();
    const { data: a } = await api.v1.videos.post(
      { filename: "a.mp4", contentType: "video/mp4", visibility: "public" },
      { headers: session.headers },
    );
    const { data: b } = await api.v1.videos.post(
      { filename: "b.mp4", contentType: "video/mp4" },
      { headers: session.headers },
    );
    expect(a?.data.playbackId).toMatch(/^pb_/);
    expect(a?.data.playbackId).not.toBe(b?.data.playbackId);
    expect(a?.data.playbackPolicy).toBe("public");
    expect(b?.data.playbackPolicy).toBe("signed");
  });
});
