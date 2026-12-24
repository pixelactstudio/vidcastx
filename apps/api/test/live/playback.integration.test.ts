import type { DeliveryConfig } from "@server/modules/v1/playback/delivery";
import { app } from "@server/app";
import { moveLiveStream } from "@server/live/lifecycle";
import { liveSettings } from "@server/live/settings";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { deliveryConfig, setDeliveryConfig } from "@server/modules/v1/playback/delivery";
import { ENDED_PLAYLIST_GRACE_MS } from "@server/modules/v1/playback/live";
import { playbackTokenExpiry, signPlaybackToken } from "@server/modules/v1/playback/token";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions } from "@vidcastx/database/schema/live-stream-schema";
import { liveOwnerKey } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";
import { FakeLiveWorker } from "./fake-live-worker";
import { insertLiveStream, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

const API = "http://localhost:4001/api/v1/playback";

const worker = new FakeLiveWorker();
beforeAll(async () => {
  await worker.start();
});
afterAll(async () => {
  await worker.stop();
});

/** The worker's master playlist of a standard stream: two renditions of the ladder. */
const MASTER = `#EXTM3U
#EXT-X-VERSION:6
#EXT-X-INDEPENDENT-SEGMENTS
#EXT-X-STREAM-INF:BANDWIDTH=2928000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"
720p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1496000,RESOLUTION=854x480,CODECS="avc1.64001e,mp4a.40.2"
480p.m3u8
`;

/** A rendition's sliding window: two segments of the session. */
function rendition(sessionId: string): string {
  return `#EXTM3U
#EXT-X-VERSION:6
#EXT-X-TARGETDURATION:2
#EXT-X-MEDIA-SEQUENCE:7
#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:14.000Z
#EXTINF:2.000000,
${sessionId}_720p_00007.ts
#EXTINF:2.000000,
${sessionId}_720p_00008.ts
`;
}

// The start of an MPEG-TS packet: sync byte 0x47, then a PAT header. A string, as the formatter and lint disagree on hex digit case.
const SEGMENT_BYTES = Buffer.from("474000100000B00D", "hex");

const MetadataKeys = [
  "playbackId",
  "title",
  "description",
  "status",
  "duration",
  "resolution",
  "aspectRatio",
  "posterUrl",
  "previewUrl",
  "playbackUrl",
  "storyboardUrl",
  "createdAt",
  "chapters",
  "captions",
  "live",
  "liveStatus",
  "liveLatency",
  "dvrWindowSeconds",
  "startedAt",
  "lastSessionEndedAt",
  "recordingPlaybackId",
  "recordingToken",
  "webrtcUrl",
  "hasVideo",
  "downloads",
];

function get(path: string, method = "GET"): Promise<Response> {
  return app.handle(new Request(`${API}/${path}`, { method, headers: { origin: "https://player.example" } }));
}

async function json(res: Response): Promise<Record<string, unknown>> {
  const body: unknown = await res.json();
  if (typeof body !== "object" || body === null) throw new Error("expected a JSON object");
  return Object.fromEntries(Object.entries(body));
}

/** A stream whose worker produces output: connected, then active, with its open session. */
async function activeStream(
  visibility: "public" | "private" = "public",
  overrides: Parameters<typeof insertLiveStream>[1] = {},
) {
  const session = await createSession();
  const stream = await insertLiveStream(session.orgId, { visibility, name: "Launch day", ...overrides });
  const connected = await moveLiveStream(stream.id, "connected");
  if (!connected.ok || !connected.openedSession) throw new Error("the fixture stream did not connect");
  const active = await moveLiveStream(stream.id, "active");
  if (!active.ok) throw new Error("the fixture stream did not go active");

  const sessionId = connected.openedSession.id;
  worker.playlist(stream.id, "index.m3u8", MASTER);
  worker.playlist(stream.id, "720p.m3u8", rendition(sessionId));
  worker.segment(stream.id, `${sessionId}_720p_00008.ts`, SEGMENT_BYTES);
  await worker.own(stream.id);
  return { session, stream, sessionId, playbackId: stream.playbackId };
}

/** End the stream's open session as the encoder leaving would. */
async function endSession(streamId: string) {
  const ended = await moveLiveStream(streamId, "idle", { endReason: "disconnected" });
  if (!ended.ok || !ended.endedSession) throw new Error("the fixture session did not end");
  return ended.endedSession;
}

describe("GET /api/v1/playback/:playbackId for a live stream", () => {
  it("describes an active public stream, with its master playlist", async () => {
    const { stream, sessionId, playbackId } = await activeStream();
    const [open] = await db.select().from(liveSessions).where(eq(liveSessions.id, sessionId));

    const res = await get(playbackId);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=1");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = await json(res);
    expect(Object.keys(body).toSorted()).toEqual(MetadataKeys.toSorted());
    expect(body).toEqual({
      playbackId,
      title: "Launch day",
      description: null,
      status: "ready",
      duration: null,
      resolution: null,
      aspectRatio: null,
      posterUrl: null,
      previewUrl: null,
      playbackUrl: `${API}/${playbackId}/master.m3u8`,
      storyboardUrl: null,
      createdAt: stream.createdAt.toISOString(),
      chapters: [],
      captions: [],
      live: true,
      liveStatus: "active",
      liveLatency: "standard",
      dvrWindowSeconds: 0,
      startedAt: open?.startedAt.toISOString(),
      lastSessionEndedAt: null,
      recordingPlaybackId: null,
      recordingToken: null,
      webrtcUrl: null,
      hasVideo: true,
      downloads: [],
    });
  });

  it("never exposes the stream's internal fields", async () => {
    const { stream, sessionId, playbackId } = await activeStream();

    const text = await (await get(playbackId)).text();

    for (const secret of [stream.id, stream.orgId, stream.streamKeyHash, sessionId, worker.baseUrl]) {
      expect(text).not.toContain(secret);
    }
  });

  it("keeps the playback URL while the encoder is reconnecting", async () => {
    const { stream, playbackId } = await activeStream();
    await moveLiveStream(stream.id, "disconnected");

    const body = await json(await get(playbackId));

    expect(body).toMatchObject({ liveStatus: "disconnected", playbackUrl: `${API}/${playbackId}/master.m3u8` });
  });

  it("answers an idle stream that never went live with no playback URL", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId, { visibility: "public" });

    const res = await get(stream.playbackId);
    const master = await get(`${stream.playbackId}/master.m3u8`);

    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({
      live: true,
      liveStatus: "idle",
      playbackUrl: null,
      lastSessionEndedAt: null,
      recordingPlaybackId: null,
    });
    expect(master.status).toBe(404);
    expect(await json(master)).toEqual({ error: "The live stream is not live" });
  });

  it("answers a connected stream with no playback URL until its output exists", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId, { visibility: "public" });
    await moveLiveStream(stream.id, "connected");

    const body = await json(await get(stream.playbackId));
    const master = await get(`${stream.playbackId}/master.m3u8`);

    expect(body).toMatchObject({ liveStatus: "connected", playbackUrl: null, lastSessionEndedAt: null });
    expect(master.status).toBe(404);
    expect(await json(master)).toEqual({ error: "The live stream is starting" });
  });

  it("answers a disabled stream with no playback URL", async () => {
    const { stream, playbackId } = await activeStream();
    expect((await json(await get(playbackId))).liveStatus).toBe("active");

    await moveLiveStream(stream.id, "disabled", { endReason: "disabled" });
    const body = await json(await get(playbackId));
    const master = await get(`${playbackId}/master.m3u8`);

    // Read straight after the move: the status move invalidated the cached lookup.
    expect(body).toMatchObject({ liveStatus: "disabled", playbackUrl: null });
    expect(master.status).toBe(404);
    expect(await json(master)).toEqual({ error: "The live stream is disabled" });
  });

  it("tells an ended stream apart: idle, with the time its last session ended", async () => {
    const { stream, playbackId } = await activeStream();
    expect((await json(await get(playbackId))).playbackUrl).not.toBeNull();

    const ended = await endSession(stream.id);
    const body = await json(await get(playbackId));
    const master = await get(`${playbackId}/master.m3u8`);

    expect(ended.endedAt).not.toBeNull();
    expect(body).toMatchObject({
      liveStatus: "idle",
      playbackUrl: null,
      startedAt: null,
      lastSessionEndedAt: ended.endedAt?.toISOString(),
      recordingPlaybackId: null,
    });
    expect(master.status).toBe(404);
    expect(await json(master)).toEqual({ error: "The live stream has ended" });
  });

  it("links the recording of the last ended session once that video is ready", async () => {
    const { session, stream, playbackId } = await activeStream();
    const ended = await endSession(stream.id);
    const recording = await insertVideo(session.orgId, { status: "processing", visibility: "public" });
    await db.update(liveSessions).set({ recordingVideoId: recording.id }).where(eq(liveSessions.id, ended.id));
    await invalidatePlayable(playbackId);

    expect((await json(await get(playbackId))).recordingPlaybackId).toBeNull();

    // L7 links the session to its recording; the recording becomes ready later.
    const ready = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    await db.update(liveSessions).set({ recordingVideoId: ready.id }).where(eq(liveSessions.id, ended.id));
    await invalidatePlayable(playbackId);

    expect(await json(await get(playbackId))).toMatchObject({
      liveStatus: "idle",
      lastSessionEndedAt: ended.endedAt?.toISOString(),
      recordingPlaybackId: ready.playbackId,
    });
  });

  it("clears the end time once the stream is live again", async () => {
    const { stream, playbackId } = await activeStream();
    await endSession(stream.id);
    expect((await json(await get(playbackId))).lastSessionEndedAt).not.toBeNull();

    await moveLiveStream(stream.id, "connected");

    expect(await json(await get(playbackId))).toMatchObject({ liveStatus: "connected", lastSessionEndedAt: null });
  });

  it("is unknown while live streaming is off", async () => {
    const { playbackId } = await activeStream();
    liveSettings.enabled = false;

    expect((await get(playbackId)).status).toBe(404);
    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(404);
  });

  it("does not count views of a live stream", async () => {
    const { playbackId } = await activeStream();

    const res = await app.handle(
      new Request(`${API}/${playbackId}/views`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ viewerId: "viewer-123456" }),
      }),
    );

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ counted: false });
  });
});

/** A DVR rendition as the worker writes it: `count` 2 s segments, the oldest numbered `first`. */
function dvrRendition(sessionId: string, first: number, count: number): string {
  const segments = Array.from(
    { length: count },
    (_, index) => `#EXTINF:2.000000,\n${sessionId}_720p_${String(first + index).padStart(5, "0")}.ts`,
  );
  return [
    "#EXTM3U",
    "#EXT-X-VERSION:6",
    "#EXT-X-TARGETDURATION:2",
    `#EXT-X-MEDIA-SEQUENCE:${String(first)}`,
    ...segments,
    "",
  ].join("\n");
}

describe("DVR", () => {
  it("tells the player how far back a stream can be watched (0 without DVR)", async () => {
    const dvr = await activeStream("public", { dvrWindowSeconds: 1800 });
    const plain = await activeStream();

    expect((await json(await get(dvr.playbackId))).dvrWindowSeconds).toBe(1800);
    expect((await json(await get(plain.playbackId))).dvrWindowSeconds).toBe(0);
  });

  it("proxies the whole DVR window of a rendition, every segment pointing at the API", async () => {
    const { stream, playbackId, sessionId } = await activeStream("public", { dvrWindowSeconds: 3600 });
    // An hour of 2 s segments, the window already sliding (the oldest still listed is number 40).
    worker.playlist(stream.id, "720p.m3u8", dvrRendition(sessionId, 40, 1800));

    const res = await get(`${playbackId}/720p.m3u8`);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=1");
    const lines = (await res.text()).split("\n");
    const segments = lines.filter((line) => line.endsWith(".ts"));
    expect(segments).toHaveLength(1800);
    expect(segments[0]).toBe(`${API}/${playbackId}/segments/public/${sessionId}/${sessionId}_720p_00040.ts`);
    expect(segments.at(-1)).toBe(`${API}/${playbackId}/segments/public/${sessionId}/${sessionId}_720p_01839.ts`);
    expect(lines).toContain("#EXT-X-MEDIA-SEQUENCE:40");
    // Still a live playlist: no end, and not an EVENT (old segments leave the window).
    expect(lines).not.toContain("#EXT-X-ENDLIST");
    expect(lines.some((line) => line.startsWith("#EXT-X-PLAYLIST-TYPE"))).toBe(false);
  });
});

describe("live playlists and segments", () => {
  it("proxies the master playlist with every variant pointing back at the API", async () => {
    const { playbackId } = await activeStream();

    const res = await get(`${playbackId}/master.m3u8`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/vnd.apple.mpegurl");
    expect(res.headers.get("cache-control")).toBe("public, max-age=1");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = await res.text();
    expect(body).toContain(`\n${API}/${playbackId}/720p.m3u8\n`);
    expect(body).toContain(`\n${API}/${playbackId}/480p.m3u8\n`);
    expect(body).toContain("RESOLUTION=1280x720");
    expect(body).not.toContain(worker.baseUrl);
  });

  it("proxies a rendition with its segments pointing at the API's segment route", async () => {
    const { playbackId, sessionId } = await activeStream();

    const res = await get(`${playbackId}/720p.m3u8`);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=1");
    const body = await res.text();
    expect(body).toContain("#EXT-X-MEDIA-SEQUENCE:7");
    expect(body).toContain("#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:14.000Z");
    expect(body).toContain(`\n${API}/${playbackId}/segments/public/${sessionId}/${sessionId}_720p_00007.ts\n`);
    expect(body).toContain(`\n${API}/${playbackId}/segments/public/${sessionId}/${sessionId}_720p_00008.ts\n`);
  });

  it("answers 404 for a rendition the worker does not have, and never asks it for the master as one", async () => {
    const { stream, playbackId } = await activeStream();

    expect((await get(`${playbackId}/1080p.m3u8`)).status).toBe(404);
    const before = worker.requestsFor(stream.id, "index.m3u8").length;
    expect((await get(`${playbackId}/index.m3u8`)).status).toBe(404);
    expect(worker.requestsFor(stream.id, "index.m3u8")).toHaveLength(before);
  });

  it("streams a segment from the worker, cached as immutable", async () => {
    const { playbackId, sessionId } = await activeStream();

    const res = await get(`${playbackId}/segments/public/${sessionId}/${sessionId}_720p_00008.ts`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("video/mp2t");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(Buffer.from(await res.arrayBuffer())).toEqual(SEGMENT_BYTES);
  });

  it("answers HEAD for a segment without a body", async () => {
    const { playbackId, sessionId } = await activeStream();

    const res = await get(`${playbackId}/segments/public/${sessionId}/${sessionId}_720p_00008.ts`, "HEAD");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe(String(SEGMENT_BYTES.length));
  });

  it("refuses segments outside the current session without asking the worker", async () => {
    const { stream, playbackId, sessionId } = await activeStream();
    const asked = worker.requests.length;

    for (const path of [
      `segments/public/lss_other/${sessionId}_720p_00008.ts`,
      `segments/public/${sessionId}/lss_other_720p_00008.ts`,
      `segments/signed/${sessionId}/${sessionId}_720p_00008.ts`,
      `segments/public/${sessionId}/720p.m3u8`,
      `segments/public/${sessionId}/..%2F..%2Fetc%2Fpasswd`,
    ]) {
      const res = await get(`${playbackId}/${path}`);
      expect(res.status, path).toBe(404);
    }
    expect(worker.requests.length).toBe(asked);
    expect(worker.requestsFor(stream.id, `${sessionId}_720p_00008.ts`)).toEqual([]);
  });

  it("answers 404 for a segment of a stream that is not live", async () => {
    const { stream, playbackId, sessionId } = await activeStream();
    await endSession(stream.id);

    const res = await get(`${playbackId}/segments/public/${sessionId}/${sessionId}_720p_00008.ts`);

    expect(res.status).toBe(404);
    expect(await json(res)).toEqual({ error: "The live stream has ended" });
  });

  it("finishes the playlists of a session that just ended, so standard players end instead of failing (LIVE-14)", async () => {
    const { stream, playbackId, sessionId } = await activeStream();
    // A viewer was watching: the session's playlists were read while it was live.
    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(200);
    expect((await get(`${playbackId}/720p.m3u8`)).status).toBe(200);

    await endSession(stream.id);

    const master = await get(`${playbackId}/master.m3u8`);
    expect(master.status).toBe(200);
    expect(await master.text()).toContain(`${API}/${playbackId}/720p.m3u8`);
    const media = await get(`${playbackId}/720p.m3u8`);
    expect(media.status).toBe(200);
    const body = await media.text();
    expect(body.trimEnd().endsWith("#EXT-X-ENDLIST")).toBe(true);
    expect(body).toContain(`${API}/${playbackId}/segments/public/${sessionId}/${sessionId}_720p_00008.ts`);
    // Its last segments still load while the worker keeps them.
    const segment = await get(`${playbackId}/segments/public/${sessionId}/${sessionId}_720p_00008.ts`);
    expect(segment.status).toBe(200);
  });

  it("stops finishing an ended session's playlists after the grace period", async () => {
    const { stream, playbackId } = await activeStream();
    expect((await get(`${playbackId}/720p.m3u8`)).status).toBe(200);
    const ended = await endSession(stream.id);
    await db
      .update(liveSessions)
      .set({ endedAt: new Date(Date.now() - ENDED_PLAYLIST_GRACE_MS - 1000) })
      .where(eq(liveSessions.id, ended.id));
    await invalidatePlayable(playbackId);

    const media = await get(`${playbackId}/720p.m3u8`);

    expect(media.status).toBe(404);
    expect(await json(media)).toEqual({ error: "The live stream has ended" });
  });

  it("asks the worker for a playlist at most once a second", async () => {
    const { stream, playbackId } = await activeStream();

    for (let i = 0; i < 5; i += 1) expect((await get(`${playbackId}/720p.m3u8`)).status).toBe(200);
    expect(worker.requestsFor(stream.id, "720p.m3u8")).toHaveLength(1);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await get(`${playbackId}/720p.m3u8`)).status).toBe(200);
    expect(worker.requestsFor(stream.id, "720p.m3u8")).toHaveLength(2);
  });

  it("answers 503 with Retry-After while no worker owns an active stream", async () => {
    const { stream, playbackId, sessionId } = await activeStream();
    await redis.del(liveOwnerKey(stream.id));

    for (const path of ["master.m3u8", "720p.m3u8", `segments/public/${sessionId}/${sessionId}_720p_00008.ts`]) {
      const res = await get(`${playbackId}/${path}`);
      expect(res.status, path).toBe(503);
      expect(res.headers.get("retry-after"), path).toBe("1");
      expect(await json(res)).toEqual({ error: "The live stream is temporarily unavailable" });
    }
  });

  it("answers 503 when the owning worker cannot be reached", async () => {
    const { stream, playbackId } = await activeStream();
    // A port nothing listens on: the connection is refused.
    const gone = new FakeLiveWorker();
    await gone.start();
    const address = gone.baseUrl;
    await gone.stop();
    await redis.set(liveOwnerKey(stream.id), address, "EX", 30);

    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(503);
  });

  it("answers 503 while the worker has not written the master playlist yet", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId, { visibility: "public" });
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "active");
    await worker.own(stream.id);

    expect((await get(`${stream.playbackId}/master.m3u8`)).status).toBe(503);
  });
});

describe("signed live streams", () => {
  it("needs a valid token for the metadata, the playlists and the segments", async () => {
    const { playbackId, sessionId } = await activeStream("private");
    const other = await signPlaybackToken("pb_someoneelse", 600);
    const segment = `segments/signed/${sessionId}/${sessionId}_720p_00008.ts`;

    for (const path of ["", "/master.m3u8", "/720p.m3u8", `/${segment}`]) {
      expect((await get(`${playbackId}${path}`)).status, path).toBe(401);
      expect((await get(`${playbackId}${path}?token=${other.token}`)).status, path).toBe(403);
    }
  });

  it("carries the token in every URL and is never cached by shared caches", async () => {
    const { session, stream, playbackId, sessionId } = await activeStream("private");
    const minted = await api.v1["live-streams"]({ id: stream.id })["playback-token"].post(
      { ttlSeconds: 600 },
      { headers: session.headers },
    );
    expect(minted.status).toBe(200);
    const token = minted.data?.token ?? "";
    const query = `?token=${encodeURIComponent(token)}`;

    const metadata = await get(`${playbackId}${query}`);
    expect(metadata.status).toBe(200);
    expect(metadata.headers.get("cache-control")).toBe("private, no-store");
    expect((await json(metadata)).playbackUrl).toBe(`${API}/${playbackId}/master.m3u8${query}`);

    const master = await get(`${playbackId}/master.m3u8${query}`);
    expect(master.headers.get("cache-control")).toBe("private, no-store");
    expect(await master.text()).toContain(`\n${API}/${playbackId}/720p.m3u8${query}\n`);

    const rendition = await get(`${playbackId}/720p.m3u8${query}`);
    expect(rendition.headers.get("cache-control")).toBe("private, no-store");
    expect(await rendition.text()).toContain(
      `\n${API}/${playbackId}/segments/signed/${sessionId}/${sessionId}_720p_00008.ts${query}\n`,
    );

    const segment = await get(`${playbackId}/segments/signed/${sessionId}/${sessionId}_720p_00008.ts${query}`);
    expect(segment.status).toBe(200);
    expect(segment.headers.get("cache-control")).toMatch(/^private, max-age=\d+$/);
    expect(segment.headers.get("cdn-cache-control")).toBeNull();
    expect(Buffer.from(await segment.arrayBuffer())).toEqual(SEGMENT_BYTES);
  });

  it("refuses tokenless playback as soon as a public stream is made private", async () => {
    const { session, stream, playbackId } = await activeStream("public");
    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(200);

    const updated = await api.v1["live-streams"]({ id: stream.id }).patch(
      { visibility: "private" },
      { headers: session.headers },
    );
    expect(updated.status).toBe(200);

    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(401);
  });
});

/** End the stream's session and link it to a ready recording of the given visibility, as L7 does. */
async function endWithRecording(
  stream: { id: string; orgId: string; playbackId: string },
  visibility: "public" | "private",
) {
  const ended = await endSession(stream.id);
  const recording = await insertVideo(stream.orgId, { status: "ready", visibility });
  await db.update(liveSessions).set({ recordingVideoId: recording.id }).where(eq(liveSessions.id, ended.id));
  await invalidatePlayable(stream.playbackId);
  return recording;
}

describe("the recording token", () => {
  it("mints a token for a signed recording, for a holder of the stream's token, expiring no later", async () => {
    const { stream, playbackId } = await activeStream("private");
    const recording = await endWithRecording(stream, "private");
    const streamToken = await signPlaybackToken(playbackId, 600);

    const res = await get(`${playbackId}?token=${encodeURIComponent(streamToken.token)}`);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = await json(res);
    expect(body.recordingPlaybackId).toBe(recording.playbackId);
    const recordingToken = body.recordingToken;
    if (typeof recordingToken !== "string") throw new TypeError("expected a recording token");

    const expiresAt = await playbackTokenExpiry(recordingToken, recording);
    expect(expiresAt).not.toBeNull();
    expect(expiresAt?.getTime()).toBeLessThanOrEqual(streamToken.expiresAt.getTime());
    // It plays the recording and nothing else.
    expect(await playbackTokenExpiry(recordingToken, { playbackId, orgId: stream.orgId })).toBeNull();
    expect((await get(`${recording.playbackId}?token=${encodeURIComponent(recordingToken)}`)).status).toBe(200);
    expect((await get(recording.playbackId)).status).toBe(401);
  });

  it("mints nothing without a valid stream token", async () => {
    const signed = await activeStream("private");
    await endWithRecording(signed.stream, "private");
    const foreign = await signPlaybackToken("pb_someoneelse", 600);

    expect((await get(signed.playbackId)).status).toBe(401);
    expect((await get(`${signed.playbackId}?token=${foreign.token}`)).status).toBe(403);

    // A public stream's viewers hold no token, so its signed recording gets none either.
    const open = await activeStream("public");
    const recording = await endWithRecording(open.stream, "private");
    expect(await json(await get(open.playbackId))).toMatchObject({
      recordingPlaybackId: recording.playbackId,
      recordingToken: null,
    });
  });

  it("is null for a public recording, which needs no token", async () => {
    const { stream, playbackId } = await activeStream("private");
    const recording = await endWithRecording(stream, "public");
    const { token } = await signPlaybackToken(playbackId, 600);

    expect(await json(await get(`${playbackId}?token=${encodeURIComponent(token)}`))).toMatchObject({
      recordingPlaybackId: recording.playbackId,
      recordingToken: null,
    });
  });
});

describe("live playback with CDN delivery", () => {
  const CDN = "https://cdn.test";
  const CDN_PUBLIC_ONLY: DeliveryConfig = { mode: "cdn", cdnUrl: CDN, edgeAuth: { kind: "none" } };
  const CDN_TOKEN: DeliveryConfig = { mode: "cdn", cdnUrl: CDN, edgeAuth: { kind: "token" } };
  const original = deliveryConfig();
  afterEach(() => {
    setDeliveryConfig(original);
  });

  /** The CDN fetches a file from the origin under the same path. */
  function atOrigin(cdnUrl: string): string {
    const prefix = `${CDN}/api/v1/playback/`;
    expect(cdnUrl.startsWith(prefix)).toBe(true);
    return cdnUrl.slice(prefix.length);
  }

  it("points a public stream's segments at the CDN, and serves them to it as immutable", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { playbackId, sessionId } = await activeStream();

    const rendition = await get(`${playbackId}/720p.m3u8`);
    expect(rendition.status).toBe(200);
    expect(rendition.headers.get("cache-control")).toBe("public, max-age=1");
    const cdnUrl = `${CDN}/api/v1/playback/${playbackId}/segments/public/${sessionId}/${sessionId}_720p_00008.ts`;
    expect(await rendition.text()).toContain(`\n${cdnUrl}\n`);

    const segment = await get(atOrigin(cdnUrl));
    expect(segment.status).toBe(200);
    expect(segment.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(Buffer.from(await segment.arrayBuffer())).toEqual(SEGMENT_BYTES);
  });

  it("keeps a signed stream's segments on the API when the CDN checks no tokens", async () => {
    setDeliveryConfig(CDN_PUBLIC_ONLY);
    const { playbackId, sessionId } = await activeStream("private");
    const { token } = await signPlaybackToken(playbackId, 600);
    const query = `?token=${encodeURIComponent(token)}`;
    const path = `${playbackId}/segments/signed/${sessionId}/${sessionId}_720p_00008.ts`;

    const rendition = await get(`${playbackId}/720p.m3u8${query}`);
    expect(await rendition.text()).toContain(`\n${API}/${path}${query}\n`);

    const segment = await get(`${path}${query}`);
    expect(segment.status).toBe(200);
    expect(segment.headers.get("cdn-cache-control")).toBeNull();
    expect((await get(path)).status).toBe(401);
  });

  it("puts a signed stream's segments on the CDN with the token when the edge checks it", async () => {
    setDeliveryConfig(CDN_TOKEN);
    const { playbackId, sessionId } = await activeStream("private");
    const { token } = await signPlaybackToken(playbackId, 600);
    const query = `?token=${encodeURIComponent(token)}`;

    const rendition = await get(`${playbackId}/720p.m3u8${query}`);
    expect(rendition.status).toBe(200);
    const cdnUrl = `${CDN}/api/v1/playback/${playbackId}/segments/signed/${sessionId}/${sessionId}_720p_00008.ts${query}`;
    expect(await rendition.text()).toContain(`\n${cdnUrl}\n`);

    const segment = await get(atOrigin(cdnUrl));
    expect(segment.status).toBe(200);
    expect(segment.headers.get("cache-control")).toMatch(/^private, max-age=\d+$/);
    expect(segment.headers.get("cdn-cache-control")).toBe("public, max-age=31536000, immutable");
    expect(Buffer.from(await segment.arrayBuffer())).toEqual(SEGMENT_BYTES);

    const other = await signPlaybackToken("pb_someoneelse", 600);
    const bare = atOrigin(cdnUrl).split("?")[0] ?? "";
    expect((await get(bare)).status).toBe(401);
    expect((await get(`${bare}?token=${other.token}`)).status).toBe(403);
  });
});

describe("POST /api/v1/live-streams/:id/playback-token", () => {
  it("mints a token for this stream's playback ID only", async () => {
    const { session, stream } = await activeStream("private");

    const res = await api.v1["live-streams"]({ id: stream.id })["playback-token"].post(undefined, {
      headers: session.headers,
    });

    expect(res.status).toBe(200);
    expect(res.data?.token).toEqual(expect.any(String));
    expect(Date.parse(res.data?.expiresAt ?? "")).toBeGreaterThan(Date.now() + 59 * 60 * 1000);
  });

  it("is a 404 for another organization's stream", async () => {
    const { stream } = await activeStream("private");
    const stranger = await createSession();

    const res = await api.v1["live-streams"]({ id: stream.id })["playback-token"].post(undefined, {
      headers: stranger.headers,
    });

    expect(res.status).toBe(404);
  });
});
