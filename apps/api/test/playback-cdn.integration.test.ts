import type { DeliveryConfig } from "@server/modules/v1/playback/delivery";
import { app } from "@server/app";
import { deliveryConfig, setDeliveryConfig } from "@server/modules/v1/playback/delivery";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { VideoService } from "@server/modules/v1/videos/service";
import { jwtVerify, SignJWT } from "jose";
import { afterEach, describe, expect, it } from "vitest";

import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import type { FakeObjectStorage } from "./helpers/fake-storage";
import { useTestApp } from "./helpers/app";
import { createOrganization } from "./helpers/auth";

const { storage } = useTestApp();

const API_HOST = "http://localhost:4001";
const API = `${API_HOST}/api/v1/playback`;
const CDN = "https://cdn.test";
const BUNNY_KEY = "bunny-security-key-for-tests";

const PRESIGNED: DeliveryConfig = { mode: "presigned" };
const CDN_PUBLIC_ONLY: DeliveryConfig = { mode: "cdn", cdnUrl: CDN, edgeAuth: { kind: "none" } };
const CDN_TOKEN: DeliveryConfig = { mode: "cdn", cdnUrl: CDN, edgeAuth: { kind: "token" } };
const CDN_BUNNY: DeliveryConfig = { mode: "cdn", cdnUrl: CDN, edgeAuth: { kind: "bunny", tokenKey: BUNNY_KEY } };

const original = deliveryConfig();
afterEach(() => {
  setDeliveryConfig(original);
});

const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=842x480
0_playlist.m3u8
`;

const RENDITION = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:6.000000,
0_segment000.ts
#EXTINF:2.500000,
0_segment001.ts
#EXT-X-ENDLIST
`;

/** Ten bytes, so ranges are easy to check. */
const SEGMENT = new TextEncoder().encode("0123456789");

// What the transcoder stores: cues pointing at regions of sprite sheets beside the VTT.
const STORYBOARD_VTT = `WEBVTT

00:00:00.000 --> 00:00:02.000
sheet-0.jpg#xywh=0,0,160,90

00:00:02.000 --> 00:00:04.000
sheet-1.jpg#xywh=0,0,160,90
`;

const SHEET = new TextEncoder().encode("jpeg-bytes");

/** Add a storyboard (VTT and two sheets) to a seeded video. */
async function addStoryboard(fake: FakeObjectStorage, video: { id: string; orgId: string }) {
  const dir = `storyboards/${video.orgId}/${video.id}`;
  await insertAsset(video.id, "storyboard", `${dir}/storyboard.vtt`);
  fake.putText(`${dir}/storyboard.vtt`, STORYBOARD_VTT);
  fake.putBytes(`${dir}/sheet-0.jpg`, SHEET);
  fake.putBytes(`${dir}/sheet-1.jpg`, SHEET);
  return dir;
}

/** The payload line of every storyboard cue. */
function cueTargets(vtt: string): string[] {
  const lines = vtt.split("\n");
  return lines.flatMap((line, index) => (line.includes("-->") ? [lines[index + 1] ?? ""] : []));
}

/** A transcoded video: DB row, playlist asset, playlists and two segments in (fake) storage. */
async function seedVideo(fake: FakeObjectStorage, visibility: "public" | "private" = "public") {
  const orgId = await createOrganization();
  const video = await insertVideo(orgId, { status: "ready", visibility });
  const dir = `processed/${orgId}/${video.id}`;
  await insertAsset(video.id, "hls_playlist", `${dir}/master.m3u8`);
  fake.putText(`${dir}/master.m3u8`, MASTER);
  fake.putText(`${dir}/0_playlist.m3u8`, RENDITION);
  fake.putBytes(`${dir}/0_segment000.ts`, SEGMENT);
  fake.putBytes(`${dir}/0_segment001.ts`, SEGMENT);
  fake.putBytes(`${dir}/secret.ts`, SEGMENT);
  return { video, dir, playbackId: video.playbackId };
}

function get(url: string, headers: Record<string, string> = {}, method = "GET"): Promise<Response> {
  return app.handle(new Request(url, { method, headers: { origin: "https://player.example", ...headers } }));
}

function uriLines(playlist: string): string[] {
  return playlist.split("\n").filter((line) => line !== "" && !line.startsWith("#"));
}

/** The rendition playlist's segment URLs. */
async function segmentUrls(playbackId: string, token?: string): Promise<string[]> {
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  const res = await get(`${API}/${playbackId}/0_playlist.m3u8${query}`);
  expect(res.status).toBe(200);
  return uriLines(await res.text());
}

/** What the CDN asks the origin for: the same path and query on the API. */
function atOrigin(cdnUrl: string): string {
  expect(cdnUrl.startsWith(`${CDN}/`)).toBe(true);
  return `${API_HOST}${cdnUrl.slice(CDN.length)}`;
}

/** The playlist version every segment URL of a video shares. */
function versionOf(url: string): string {
  const match = /\/segments\/(?:public|signed)\/(\d+(?:p\d+)?)\//.exec(url);
  if (!match?.[1]) throw new Error(`no version in ${url}`);
  return match[1];
}

describe("presigned delivery (the default)", () => {
  it("keeps presigned segment URLs and serves nothing on the segment route", async () => {
    setDeliveryConfig(PRESIGNED);
    const { dir, playbackId } = await seedVideo(storage());

    const urls = await segmentUrls(playbackId);
    expect(urls).toEqual([
      `https://storage.test/${dir}/0_segment000.ts?signed=1&expires=7200`,
      `https://storage.test/${dir}/0_segment001.ts?signed=1&expires=7200`,
    ]);

    const res = await get(`${API}/${playbackId}/segments/public/1/0_segment000.ts`);
    expect(res.status).toBe(404);
    expect(storage().streamed).toEqual([]);
  });
});

describe("CDN delivery of a public video", () => {
  it("points the rendition playlist at stable CDN URLs that shared caches may keep", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { playbackId } = await seedVideo(storage());

    const res = await get(`${API}/${playbackId}/0_playlist.m3u8`);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    const urls = uriLines(await res.text());

    expect(urls).toHaveLength(2);
    const version = versionOf(urls[0] ?? "");
    expect(urls).toEqual([
      `${CDN}/api/v1/playback/${playbackId}/segments/public/${version}/0_segment000.ts`,
      `${CDN}/api/v1/playback/${playbackId}/segments/public/${version}/0_segment001.ts`,
    ]);
    // Stable: the next viewer gets the very same URLs.
    expect(await segmentUrls(playbackId)).toEqual(urls);
  });

  it("gives a video made public again new segment URLs, so a CDN never serves what it cached before", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { video, playbackId } = await seedVideo(storage());
    const [before = ""] = await segmentUrls(playbackId);

    await VideoService.updateMetadata(video.id, video.orgId, { visibility: "private" });
    expect((await get(atOrigin(before))).status).toBe(404);
    await VideoService.updateMetadata(video.id, video.orgId, { visibility: "public" });
    const [after = ""] = await segmentUrls(playbackId);

    expect(versionOf(after)).not.toBe(versionOf(before));
    expect((await get(atOrigin(after))).status).toBe(200);
    // The old URL stays refused at the origin: only a CDN copy cached earlier could still answer it.
    expect((await get(atOrigin(before))).status).toBe(404);
    // Republishing an already public video keeps its URLs (and the CDN's cache).
    await VideoService.updateMetadata(video.id, video.orgId, { visibility: "public" });
    expect(await segmentUrls(playbackId)).toEqual([after, expect.any(String)]);
  });

  it("serves a segment as the CDN's origin, cacheable for a year", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { dir, playbackId } = await seedVideo(storage());
    const [first = ""] = await segmentUrls(playbackId);

    const res = await get(atOrigin(first));

    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(SEGMENT);
    expect(res.headers.get("content-type")).toBe("video/mp2t");
    expect(res.headers.get("content-length")).toBe("10");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("cdn-cache-control")).toBeNull();
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("etag")).toBe('"fake-etag"');
    expect(res.headers.get("last-modified")).toBe("Thu, 01 Jan 2026 00:00:00 GMT");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(storage().streamed).toEqual([{ key: `${dir}/0_segment000.ts`, range: undefined }]);
  });

  it("serves byte ranges, and refuses one past the end", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { playbackId } = await seedVideo(storage());
    const [first = ""] = await segmentUrls(playbackId);

    const middle = await get(atOrigin(first), { range: "bytes=2-5" });
    expect(middle.status).toBe(206);
    expect(await middle.text()).toBe("2345");
    expect(middle.headers.get("content-range")).toBe("bytes 2-5/10");
    expect(middle.headers.get("content-length")).toBe("4");

    const tail = await get(atOrigin(first), { range: "bytes=-3" });
    expect(tail.status).toBe(206);
    expect(await tail.text()).toBe("789");

    const past = await get(atOrigin(first), { range: "bytes=50-" });
    expect(past.status).toBe(416);
    expect(past.headers.get("content-range")).toBe("bytes */10");

    // Several ranges are not supported: the whole segment, as HTTP allows.
    const multi = await get(atOrigin(first), { range: "bytes=0-1,4-5" });
    expect(multi.status).toBe(200);
    expect(await multi.text()).toBe("0123456789");
  });

  it("answers HEAD with the headers and no body", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { playbackId } = await seedVideo(storage());
    const [first = ""] = await segmentUrls(playbackId);

    const res = await get(atOrigin(first), {}, "HEAD");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe("10");
    expect(res.headers.get("content-type")).toBe("video/mp2t");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await res.text()).toBe("");
    expect(storage().streamed).toEqual([]);
  });

  it("refuses an outdated version, other files and paths that leave the video's folder", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { playbackId } = await seedVideo(storage());
    const [first = ""] = await segmentUrls(playbackId);
    const version = versionOf(first);
    const base = `${API}/${playbackId}/segments/public`;

    for (const path of [
      `${base}/1/0_segment000.ts`,
      `${base}/${version}/0_playlist.m3u8`,
      `${base}/${version}/master.m3u8`,
      `${base}/${version}/..%2F..%2Fsecret.ts`,
      `${base}/${version}/..%2Fother-video%2F0_segment000.ts`,
      `${base}/${version}/%2Fetc%2Fpasswd.ts`,
      `${base}/${version}/0_segment999.ts`,
      `${API}/${playbackId}/segments/private/${version}/0_segment000.ts`,
      `${API}/pb_doesnotexist/segments/public/${version}/0_segment000.ts`,
    ]) {
      expect((await get(path)).status, path).toBe(404);
    }
    // Only the one missing segment ever reached storage.
    expect(storage().streamed.map((read) => read.key.split("/").at(-1))).toEqual(["0_segment999.ts"]);
  });

  it("never serves a signed video under its public URLs, even with a valid token", async () => {
    setDeliveryConfig(CDN_TOKEN);
    const { playbackId } = await seedVideo(storage(), "private");
    const { token } = await signPlaybackToken(playbackId, 600);
    const [first = ""] = await segmentUrls(playbackId, token);
    const asPublic = atOrigin(first).replace("/segments/signed/", "/segments/public/");

    expect((await get(asPublic)).status).toBe(404);
    expect((await get(asPublic.split("?")[0] ?? "")).status).toBe(404);
    expect(storage().streamed).toEqual([]);
  });
});

describe("CDN delivery of a signed video", () => {
  it("keeps presigned segments when the CDN does not check tokens", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { dir, playbackId } = await seedVideo(storage(), "private");
    const { token } = await signPlaybackToken(playbackId, 600);

    // API-08: the presigned segments never outlive the token (600 s, a second or so already spent).
    const urls = await segmentUrls(playbackId, token);
    expect(urls.map((url) => url.replace(/expires=(59\d|600)$/, "expires=token"))).toEqual([
      `https://storage.test/${dir}/0_segment000.ts?signed=1&expires=token`,
      `https://storage.test/${dir}/0_segment001.ts?signed=1&expires=token`,
    ]);
    const res = await get(`${API}/${playbackId}/segments/signed/1/0_segment000.ts?token=${token}`);
    expect(res.status).toBe(404);
  });

  describe("with the playback token checked at the edge", () => {
    it("carries the token on every segment URL, in a playlist no shared cache keeps", async () => {
      setDeliveryConfig(CDN_TOKEN);
      const { playbackId } = await seedVideo(storage(), "private");
      const { token } = await signPlaybackToken(playbackId, 600);

      const res = await get(`${API}/${playbackId}/0_playlist.m3u8?token=${token}`);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      const urls = uriLines(await res.text());
      const version = versionOf(urls[0] ?? "");
      expect(urls).toEqual([
        `${CDN}/api/v1/playback/${playbackId}/segments/signed/${version}/0_segment000.ts?token=${token}`,
        `${CDN}/api/v1/playback/${playbackId}/segments/signed/${version}/0_segment001.ts?token=${token}`,
      ]);
    });

    it("serves the segment with a valid token, cached by browsers no longer than the token lives", async () => {
      setDeliveryConfig(CDN_TOKEN);
      const { playbackId } = await seedVideo(storage(), "private");
      const { token } = await signPlaybackToken(playbackId, 600);
      const [first = ""] = await segmentUrls(playbackId, token);

      const res = await get(atOrigin(first));

      expect(res.status).toBe(200);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(SEGMENT);
      const cacheControl = res.headers.get("cache-control") ?? "";
      const maxAge = Number(/^private, max-age=(\d+)$/.exec(cacheControl)?.[1]);
      expect(maxAge).toBeGreaterThan(590);
      expect(maxAge).toBeLessThanOrEqual(600);
      // The CDN may keep it, because its edge checks the token on every request.
      expect(res.headers.get("cdn-cache-control")).toBe("public, max-age=31536000, immutable");
    });

    it("swaps a token the edge cannot check for a server token that expires with it", async () => {
      setDeliveryConfig(CDN_TOKEN);
      const { playbackId } = await seedVideo(storage(), "private");
      // Signed with PLAYBACK_SIGNING_SECRET_PREVIOUS (test/setup/env.ts): the API accepts it, the edge would not.
      const exp = Math.floor(Date.now() / 1000) + 600;
      const previous = await new SignJWT({})
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(playbackId)
        .setAudience("playback")
        .setExpirationTime(exp)
        .sign(new TextEncoder().encode("test-previous-playback-secret-at-least-32-chars"));

      const [first = ""] = await segmentUrls(playbackId, previous);
      const edgeToken = new URL(first).searchParams.get("token") ?? "";
      expect(edgeToken).not.toBe(previous);
      const { payload } = await jwtVerify(
        edgeToken,
        new TextEncoder().encode("test-playback-signing-secret-at-least-32-chars"),
        { audience: "playback", subject: playbackId },
      );
      expect(payload.exp).toBe(exp);
      expect((await get(atOrigin(first))).status).toBe(200);
    });

    it("refuses the segment without a token and with a bad, expired or foreign one", async () => {
      setDeliveryConfig(CDN_TOKEN);
      const { playbackId } = await seedVideo(storage(), "private");
      const other = await seedVideo(storage(), "private");
      const { token } = await signPlaybackToken(playbackId, 600);
      const [first = ""] = await segmentUrls(playbackId, token);
      const bare = atOrigin(first).split("?")[0] ?? "";
      const expired = await signPlaybackToken(playbackId, 60, new Date(Date.now() - 3600 * 1000));
      const foreign = await signPlaybackToken(other.playbackId, 600);

      expect((await get(bare)).status).toBe(401);
      expect((await get(`${bare}?token=nope`)).status).toBe(403);
      expect((await get(`${bare}?token=${token.slice(0, -2)}xx`)).status).toBe(403);
      expect((await get(`${bare}?token=${expired.token}`)).status).toBe(403);
      expect((await get(`${bare}?token=${foreign.token}`)).status).toBe(403);
      expect((await get(bare, {}, "HEAD")).status).toBe(401);
      expect(storage().streamed).toEqual([]);
    });
  });

  describe("with Bunny token authentication", () => {
    it("signs each segment URL for this video's signed segments until the playback token expires", async () => {
      setDeliveryConfig(CDN_BUNNY);
      const { playbackId } = await seedVideo(storage(), "private");
      const { token, expiresAt } = await signPlaybackToken(playbackId, 600);

      const urls = await segmentUrls(playbackId, token);

      const url = new URL(urls[0] ?? "");
      expect(`${url.origin}${url.pathname}`).toBe(
        `${CDN}/api/v1/playback/${playbackId}/segments/signed/${versionOf(url.pathname)}/0_segment000.ts`,
      );
      expect(url.searchParams.get("token")).toMatch(/^HS256-[\w-]+$/);
      expect(url.searchParams.get("token_path")).toBe(`/api/v1/playback/${playbackId}/segments/signed/`);
      expect(url.searchParams.get("expires")).toBe(String(Math.floor(expiresAt.getTime() / 1000)));
      // The playback token itself never reaches the CDN in Bunny mode.
      expect(urls.join("\n")).not.toContain(token);
    });

    it("serves the segment with the Bunny token and refuses a missing, tampered or foreign one", async () => {
      setDeliveryConfig(CDN_BUNNY);
      const { playbackId } = await seedVideo(storage(), "private");
      const other = await seedVideo(storage(), "private");
      const { token } = await signPlaybackToken(playbackId, 600);
      const { token: otherToken } = await signPlaybackToken(other.playbackId, 600);
      const [first = ""] = await segmentUrls(playbackId, token);
      const [otherFirst = ""] = await segmentUrls(other.playbackId, otherToken);
      const origin = new URL(atOrigin(first));
      const bare = `${origin.origin}${origin.pathname}`;

      const ok = await get(origin.toString());
      expect(ok.status).toBe(200);
      expect(ok.headers.get("cdn-cache-control")).toBe("public, max-age=31536000, immutable");

      const tampered = new URL(origin);
      tampered.searchParams.set("token", `${origin.searchParams.get("token") ?? ""}x`);
      const later = new URL(origin);
      later.searchParams.set("expires", String(Number(origin.searchParams.get("expires")) + 3600));
      const playbackToken = new URL(origin);
      playbackToken.searchParams.set("token", token);
      // The other video's valid Bunny query, on this video's segment.
      const borrowed = `${bare}${new URL(otherFirst).search}`;

      expect((await get(bare)).status).toBe(401);
      expect((await get(tampered.toString())).status).toBe(403);
      expect((await get(later.toString())).status).toBe(403);
      expect((await get(playbackToken.toString())).status).toBe(403);
      expect((await get(borrowed)).status).toBe(403);
    });
  });
});

describe("CDN delivery of storyboards", () => {
  it("keeps presigned sheets in presigned mode", async () => {
    setDeliveryConfig(PRESIGNED);
    const { video, playbackId } = await seedVideo(storage());
    const dir = await addStoryboard(storage(), video);

    const res = await get(`${API}/${playbackId}/storyboard.vtt`);

    expect(res.headers.get("cache-control")).toBe("private, max-age=60");
    expect(cueTargets(await res.text())).toEqual([
      `https://storage.test/${dir}/sheet-0.jpg?signed=1&expires=7200#xywh=0,0,160,90`,
      `https://storage.test/${dir}/sheet-1.jpg?signed=1&expires=7200#xywh=0,0,160,90`,
    ]);
  });

  it("points a public video's sheets at the CDN and serves them as its origin", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { video, playbackId } = await seedVideo(storage());
    await addStoryboard(storage(), video);

    const res = await get(`${API}/${playbackId}/storyboard.vtt`);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    const targets = cueTargets(await res.text());
    const match = /\/segments\/public\/(sb-\d+)\/sheet-0\.jpg#xywh=0,0,160,90$/.exec(targets[0] ?? "");
    const version = match?.[1] ?? "";
    expect(targets).toEqual([
      `${CDN}/api/v1/playback/${playbackId}/segments/public/${version}/sheet-0.jpg#xywh=0,0,160,90`,
      `${CDN}/api/v1/playback/${playbackId}/segments/public/${version}/sheet-1.jpg#xywh=0,0,160,90`,
    ]);

    const sheet = await get(atOrigin((targets[0] ?? "").split("#")[0] ?? ""));
    expect(sheet.status).toBe(200);
    expect(sheet.headers.get("content-type")).toBe("image/jpeg");
    expect(sheet.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(new Uint8Array(await sheet.arrayBuffer())).toEqual(SHEET);
  });

  it("keeps segments and sheets apart: each version serves only its own folder and kind", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { video, playbackId } = await seedVideo(storage());
    await addStoryboard(storage(), video);
    const [segment = ""] = await segmentUrls(playbackId);
    const sheetUrl = cueTargets(await (await get(`${API}/${playbackId}/storyboard.vtt`)).text())[0] ?? "";
    const segmentVersion = versionOf(segment);
    const sheetVersion = /\/(sb-\d+)\//.exec(sheetUrl)?.[1] ?? "";
    const base = `${API}/${playbackId}/segments/public`;

    for (const path of [
      `${base}/${segmentVersion}/sheet-0.jpg`,
      `${base}/${sheetVersion}/0_segment000.ts`,
      `${base}/${sheetVersion}/storyboard.vtt`,
      `${base}/sb-1/sheet-0.jpg`,
      `${base}/sb-/sheet-0.jpg`,
    ]) {
      expect((await get(path)).status, path).toBe(404);
    }
    expect(storage().streamed).toEqual([]);
  });

  it("carries the token on a signed video's sheets and refuses them without it", async () => {
    setDeliveryConfig(CDN_TOKEN);
    const { video, playbackId } = await seedVideo(storage(), "private");
    await addStoryboard(storage(), video);
    const { token } = await signPlaybackToken(playbackId, 600);

    const res = await get(`${API}/${playbackId}/storyboard.vtt?token=${token}`);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const [first = ""] = cueTargets(await res.text());
    expect(first).toMatch(
      new RegExp(
        `^${CDN}/api/v1/playback/${playbackId}/segments/signed/sb-\\d+/sheet-0\\.jpg\\?token=${token}#xywh=0,0,160,90$`,
      ),
    );

    const url = atOrigin(first.split("#")[0] ?? "");
    expect((await get(url)).status).toBe(200);
    expect((await get(url.split("?")[0] ?? "")).status).toBe(401);
    expect((await get(`${url.split("?")[0] ?? ""}?token=nope`)).status).toBe(403);
  });
});
