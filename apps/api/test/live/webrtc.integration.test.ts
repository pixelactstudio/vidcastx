import type { IngestServer } from "@server/live/ingest-servers";
/**
 * WebRTC playback (WHEP, L13): the `webrtcUrl` in playback metadata, the API's WHEP proxy in front
 * of MediaMTX's WebRTC listener (a fake one here), and the read checks MediaMTX asks
 * `/internal/live/auth` for (viewers with their playback token, the Opus relay with the read secret).
 */
import { app } from "@server/app";
import { webrtcPath } from "@server/live/ingest";
import { LIVE_READER_USER, LIVE_RELAY_USER } from "@server/live/ingest-auth";
import { moveLiveStream } from "@server/live/lifecycle";
import { setMediaMtxClient } from "@server/live/mediamtx";
import { liveSettings } from "@server/live/settings";
import { generateStreamKey } from "@server/live/stream-key";
import { liveAuthRateLimiter } from "@server/modules/internal/rate-limiter";
import { whepRateLimiter } from "@server/modules/v1/playback/rate-limit";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { generateId } from "@vidcastx/database/utils/id";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createOrganization, createSession } from "../helpers/auth";
import { FakeMediaMtx } from "./fake-mediamtx";
import { FAKE_ANSWER, FAKE_SESSION_ID, FakeWhepServer } from "./fake-whep";
import { insertLiveStream, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

const API = "http://localhost:4001/api/v1/playback";
const OFFER = "v=0\r\no=- 4611731400430051336 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";
const READ_SECRET = "r".repeat(40);

const mediaMtx = new FakeWhepServer();
/** MediaMTX's control API, which the API asks how many WebRTC viewers a stream has. */
let controlApi = new FakeMediaMtx();
/** The WHEP listener of a second ingest server, `eu-2`. */
const secondMediaMtx = new FakeWhepServer();
beforeAll(async () => {
  await mediaMtx.start();
  await secondMediaMtx.start();
});
afterAll(async () => {
  await mediaMtx.stop();
  await secondMediaMtx.stop();
});

/** Give the install's (default) ingest server this WHEP address; null turns WebRTC off. */
function setWebrtcUrl(url: string | null): void {
  liveSettings.ingestServers = liveSettings.ingestServers.map((server) => ({ ...server, webrtcUrl: url }));
}

beforeEach(async () => {
  mediaMtx.reset();
  secondMediaMtx.reset();
  setWebrtcUrl(mediaMtx.baseUrl);
  liveSettings.readSecret = READ_SECRET;
  await liveAuthRateLimiter.clear();
  await whepRateLimiter.clear();
  controlApi = new FakeMediaMtx();
  setMediaMtxClient(controlApi);
});

type StreamOverrides = Parameters<typeof insertLiveStream>[1];

/** A stream that plays (connected, then active) with WebRTC playback on unless overridden. */
async function playingStream(overrides: StreamOverrides = {}) {
  const orgId = await createOrganization();
  const id = generateId("ls");
  const { hash, streamKey } = generateStreamKey(id);
  const stream = await insertLiveStream(orgId, {
    id,
    streamKeyHash: hash,
    visibility: "public",
    webrtcPlayback: true,
    ...overrides,
  });
  const connected = await moveLiveStream(stream.id, "connected");
  if (!connected.ok) throw new Error("the fixture stream did not connect");
  const active = await moveLiveStream(stream.id, "active");
  if (!active.ok) throw new Error("the fixture stream did not go active");
  return { stream, streamKey };
}

function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("origin", "https://player.example");
  return app.handle(new Request(`${API}/${path}`, { ...init, headers }));
}

function offer(playbackId: string, query = ""): Promise<Response> {
  return request(`${playbackId}/whep${query}`, {
    method: "POST",
    headers: { "content-type": "application/sdp" },
    body: OFFER,
  });
}

async function metadata(playbackId: string, query = ""): Promise<Record<string, unknown>> {
  const body: unknown = await (await request(`${playbackId}${query}`)).json();
  if (typeof body !== "object" || body === null) throw new Error("expected a JSON object");
  return Object.fromEntries(Object.entries(body));
}

function basic(user: string, password: string): string {
  return `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
}

describe("webrtcUrl in playback metadata", () => {
  it("is the WHEP route while an opted-in stream plays", async () => {
    const { stream } = await playingStream();

    expect(await metadata(stream.playbackId)).toMatchObject({
      liveStatus: "active",
      playbackUrl: `${API}/${stream.playbackId}/master.m3u8`,
      webrtcUrl: `${API}/${stream.playbackId}/whep`,
    });
  });

  it("carries the token of a signed stream", async () => {
    const { stream } = await playingStream({ visibility: "private" });
    const { token } = await signPlaybackToken(stream.playbackId, 600);

    const body = await metadata(stream.playbackId, `?token=${token}`);

    expect(body.webrtcUrl).toBe(`${API}/${stream.playbackId}/whep?token=${encodeURIComponent(token)}`);
  });

  it("is null for a stream that did not opt in, with WebRTC off on the install, and while not playing", async () => {
    const { stream: notOptedIn } = await playingStream({ webrtcPlayback: false });
    expect((await metadata(notOptedIn.playbackId)).webrtcUrl).toBeNull();

    const { stream } = await playingStream();
    setWebrtcUrl(null);
    expect((await metadata(stream.playbackId)).webrtcUrl).toBeNull();

    const idle = await insertLiveStream(await createOrganization(), { visibility: "public", webrtcPlayback: true });
    setWebrtcUrl(mediaMtx.baseUrl);
    expect((await metadata(idle.playbackId)).webrtcUrl).toBeNull();
  });

  it("comes with Low-Latency HLS and the DVR window for a low-latency stream", async () => {
    const { stream } = await playingStream({ latency: "low", dvrWindowSeconds: 120 });

    // The player plays over WebRTC, and falls back (or seeks back into the window) to LL-HLS.
    expect(await metadata(stream.playbackId)).toMatchObject({
      liveStatus: "active",
      liveLatency: "low",
      dvrWindowSeconds: 120,
      playbackUrl: `${API}/${stream.playbackId}/master.m3u8`,
      webrtcUrl: `${API}/${stream.playbackId}/whep`,
    });
  });

  it("is null for a video", async () => {
    const orgId = await createOrganization();
    const video = await insertVideo(orgId, { status: "ready", visibility: "public" });

    expect((await metadata(video.playbackId)).webrtcUrl).toBeNull();
  });
});

describe("POST /api/v1/playback/:playbackId/whep", () => {
  it("hands the offer to MediaMTX as the viewer and returns its answer with the session's URL", async () => {
    const { stream } = await playingStream();

    const res = await offer(stream.playbackId);

    expect(res.status).toBe(201);
    expect(res.headers.get("content-type")).toBe("application/sdp");
    expect(res.headers.get("location")).toBe(`${API}/${stream.playbackId}/whep/${FAKE_SESSION_ID}`);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-expose-headers")).toBe("Location");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe(FAKE_ANSWER);
    expect(mediaMtx.requests).toEqual([
      {
        method: "POST",
        path: `/webrtc/${stream.id}/whep`,
        authorization: basic(stream.playbackId, ""),
        contentType: "application/sdp",
        body: OFFER,
      },
    ]);
  });

  it("never shows the stream ID or MediaMTX's address to the viewer", async () => {
    const { stream } = await playingStream();

    const res = await offer(stream.playbackId);
    const visible = `${[...res.headers.values()].join("\n")}\n${await res.text()}`;

    expect(visible).not.toContain(stream.id);
    expect(visible).not.toContain(mediaMtx.baseUrl);
  });

  it("needs a valid token for a signed stream, and passes it on to MediaMTX", async () => {
    const { stream } = await playingStream({ visibility: "private" });
    const { token } = await signPlaybackToken(stream.playbackId, 600);

    expect((await offer(stream.playbackId)).status).toBe(401);
    expect((await offer(stream.playbackId, "?token=not-a-token")).status).toBe(403);
    expect(mediaMtx.requests).toHaveLength(0);

    const res = await offer(stream.playbackId, `?token=${token}`);
    expect(res.status).toBe(201);
    expect(mediaMtx.requests[0]?.authorization).toBe(basic(stream.playbackId, token));
  });

  it("answers 404 without asking MediaMTX when WebRTC playback is not on, or the stream is not playing", async () => {
    const { stream: notOptedIn } = await playingStream({ webrtcPlayback: false });
    const notOptedInRes = await offer(notOptedIn.playbackId);
    expect(notOptedInRes.status).toBe(404);
    expect(await notOptedInRes.json()).toEqual({ error: "WebRTC playback is not enabled for this stream" });

    const idle = await insertLiveStream(await createOrganization(), { visibility: "public", webrtcPlayback: true });
    const idleRes = await offer(idle.playbackId);
    expect(idleRes.status).toBe(404);
    expect(await idleRes.json()).toEqual({ error: "The live stream is not live" });

    const { stream } = await playingStream();
    setWebrtcUrl(null);
    expect((await offer(stream.playbackId)).status).toBe(404);

    const video = await insertVideo(await createOrganization(), { status: "ready", visibility: "public" });
    expect((await offer(video.playbackId)).status).toBe(404);
    expect((await offer("pb_unknown")).status).toBe(404);
    expect(mediaMtx.requests).toHaveLength(0);
  });

  it("maps MediaMTX's refusals: a bad offer stays 400, an auth refusal is 403, anything else 503", async () => {
    const { stream } = await playingStream();

    mediaMtx.offerStatus = 400;
    expect((await offer(stream.playbackId)).status).toBe(400);
    mediaMtx.offerStatus = 401;
    expect((await offer(stream.playbackId)).status).toBe(403);
    mediaMtx.offerStatus = 404;
    expect((await offer(stream.playbackId)).status).toBe(404);
    mediaMtx.offerStatus = 500;
    const failed = await offer(stream.playbackId);
    expect(failed.status).toBe(503);
    expect(failed.headers.get("retry-after")).toBe("1");
  });

  it("answers 503 when MediaMTX cannot be reached", async () => {
    const { stream } = await playingStream();
    setWebrtcUrl("http://127.0.0.1:9");

    const res = await offer(stream.playbackId);

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "WebRTC playback is unavailable; play over HLS" });
  });

  it("refuses an empty offer", async () => {
    const { stream } = await playingStream();

    const res = await request(`${stream.playbackId}/whep`, { method: "POST", body: "" });

    expect(res.status).toBe(400);
    expect(mediaMtx.requests).toHaveLength(0);
  });

  it("answers the browser's preflight for any origin", async () => {
    const { stream } = await playingStream();

    const preflight = await request(`${stream.playbackId}/whep`, {
      method: "OPTIONS",
      headers: { "access-control-request-method": "POST", "access-control-request-headers": "content-type" },
    });
    const sessionPreflight = await request(`${stream.playbackId}/whep/${FAKE_SESSION_ID}`, {
      method: "OPTIONS",
      headers: { "access-control-request-method": "DELETE" },
    });

    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("*");
    expect(preflight.headers.get("access-control-allow-methods")).toBe("POST, OPTIONS");
    expect(preflight.headers.get("access-control-allow-headers")).toBe("Content-Type");
    expect(sessionPreflight.status).toBe(204);
    expect(sessionPreflight.headers.get("access-control-allow-methods")).toBe("DELETE, OPTIONS");
  });
});

describe("DELETE /api/v1/playback/:playbackId/whep/:sessionId", () => {
  it("ends the session on MediaMTX", async () => {
    const { stream } = await playingStream();

    const res = await request(`${stream.playbackId}/whep/${FAKE_SESSION_ID}`, { method: "DELETE" });

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(mediaMtx.requests).toMatchObject([
      { method: "DELETE", path: `/webrtc/${stream.id}/whep/${FAKE_SESSION_ID}` },
    ]);
  });

  it("answers 404 for a session MediaMTX does not know, and for a video", async () => {
    const { stream } = await playingStream();
    mediaMtx.deleteStatus = 404;
    expect((await request(`${stream.playbackId}/whep/${FAKE_SESSION_ID}`, { method: "DELETE" })).status).toBe(404);

    const video = await insertVideo(await createOrganization(), { status: "ready", visibility: "public" });
    expect((await request(`${video.playbackId}/whep/${FAKE_SESSION_ID}`, { method: "DELETE" })).status).toBe(404);
  });

  it("refuses a session ID that is not one", async () => {
    const { stream } = await playingStream();

    const res = await request(`${stream.playbackId}/whep/..%2F..%2Fv3%2Fpaths`, { method: "DELETE" });

    expect(res.status).toBe(400);
    expect(mediaMtx.requests).toHaveLength(0);
  });
});

const auth = (body: { action: string; path: string; user?: string; password?: string }, server?: string) =>
  api.internal.live.auth.post(
    { protocol: "webrtc", ip: "172.18.0.5", ...body },
    server === undefined ? {} : { query: { server } },
  );

/** Two servers: `default` and `eu-2`, each with its own MediaMTX and WHEP listener. */
function useTwoServers(eu2WebrtcUrl: string | null = secondMediaMtx.baseUrl): void {
  const [first] = liveSettings.ingestServers;
  if (!first) throw new Error("the install has no ingest server");
  const second: IngestServer = {
    id: "eu-2",
    rtmp: "rtmp://eu-2.live.example.com:1935",
    rtmps: null,
    srt: "srt://eu-2.live.example.com:8890",
    apiUrl: "http://mediamtx-eu-2:9997",
    rtsp: { host: "mediamtx-eu-2", port: 8554 },
    hls: { url: "http://mediamtx-eu-2:8888", port: 8888 },
    webrtcUrl: eu2WebrtcUrl,
    down: false,
  };
  liveSettings.ingestServers = [first, second];
}

describe("a stream on a non-default ingest server", () => {
  it("sends the offer and the session's end to the stream's own server's MediaMTX", async () => {
    useTwoServers();
    const { stream } = await playingStream({ ingestServerId: "eu-2" });

    const res = await offer(stream.playbackId);
    expect(res.status).toBe(201);
    expect(await res.text()).toBe(FAKE_ANSWER);
    const ended = await request(`${stream.playbackId}/whep/${FAKE_SESSION_ID}`, { method: "DELETE" });
    expect(ended.status).toBe(204);

    expect(mediaMtx.requests).toHaveLength(0);
    expect(secondMediaMtx.requests).toMatchObject([
      { method: "POST", path: `/webrtc/${stream.id}/whep`, authorization: basic(stream.playbackId, "") },
      { method: "DELETE", path: `/webrtc/${stream.id}/whep/${FAKE_SESSION_ID}` },
    ]);
  });

  it("keeps a stream on the default server on the default MediaMTX", async () => {
    useTwoServers();
    const { stream } = await playingStream({ ingestServerId: "default" });

    expect((await offer(stream.playbackId)).status).toBe(201);

    expect(mediaMtx.requests).toHaveLength(1);
    expect(secondMediaMtx.requests).toHaveLength(0);
  });

  it("offers no WebRTC when the stream's server has none, even if another server does", async () => {
    useTwoServers(null);
    const { stream } = await playingStream({ ingestServerId: "eu-2" });

    expect((await metadata(stream.playbackId)).webrtcUrl).toBeNull();
    expect((await offer(stream.playbackId)).status).toBe(404);
    expect(mediaMtx.requests).toHaveLength(0);
  });

  it("lets only the stream's own server read its WebRTC path", async () => {
    useTwoServers();
    const { stream } = await playingStream({ ingestServerId: "eu-2" });
    const read = (server?: string) =>
      auth({ action: "read", path: `webrtc/${stream.id}`, user: stream.playbackId }, server);

    expect((await read("eu-2")).status).toBe(200);
    expect((await read("default")).status).toBe(401);
  });
});

describe("POST /internal/live/auth: WebRTC viewers", () => {
  it("lets a viewer of a public stream read its WebRTC path with the playback ID", async () => {
    const { stream } = await playingStream();

    const { status } = await auth({ action: "read", path: `webrtc/${stream.id}`, user: stream.playbackId });

    expect(status).toBe(200);
  });

  it("needs the playback token of a signed stream", async () => {
    const { stream } = await playingStream({ visibility: "private" });
    const { token } = await signPlaybackToken(stream.playbackId, 600);
    const other = await signPlaybackToken("pb_other", 600);
    const read = (password?: string) =>
      auth({ action: "read", path: `webrtc/${stream.id}`, user: stream.playbackId, password });

    expect((await read()).status).toBe(401);
    expect((await read("not-a-token")).status).toBe(401);
    expect((await read(other.token)).status).toBe(401);
    expect((await read(token)).status).toBe(200);
  });

  it("refuses another playback ID, a stream without WebRTC playback, and an install without it", async () => {
    const { stream } = await playingStream();
    const { stream: notOptedIn } = await playingStream({ webrtcPlayback: false });

    expect((await auth({ action: "read", path: `webrtc/${stream.id}`, user: "pb_other" })).status).toBe(401);
    expect((await auth({ action: "read", path: `webrtc/${stream.id}` })).status).toBe(401);
    expect((await auth({ action: "read", path: `webrtc/${notOptedIn.id}`, user: notOptedIn.playbackId })).status).toBe(
      401,
    );

    setWebrtcUrl(null);
    expect((await auth({ action: "read", path: `webrtc/${stream.id}`, user: stream.playbackId })).status).toBe(401);
  });

  it("refuses a stream that is not playing", async () => {
    const idle = await insertLiveStream(await createOrganization(), { visibility: "public", webrtcPlayback: true });

    const { status, error } = await auth({ action: "read", path: `webrtc/${idle.id}`, user: idle.playbackId });

    expect(status).toBe(403);
    expect(error?.value).toEqual({ error: "The live stream is not playing" });
  });

  it("does not count refused viewers toward the rate limit: they all come through the API", async () => {
    const { stream } = await playingStream();
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await auth({ action: "read", path: `webrtc/${stream.id}`, user: "pb_wrong", password: "x" });
    }

    const { status } = await auth({ action: "read", path: `webrtc/${stream.id}`, user: stream.playbackId });

    expect(status).toBe(200);
  });

  it("never lets a viewer publish, nor read the ingest path", async () => {
    const { stream, streamKey } = await playingStream();

    expect((await auth({ action: "publish", path: `webrtc/${stream.id}`, user: stream.playbackId })).status).toBe(401);
    expect((await auth({ action: "publish", path: `webrtc/${stream.id}`, password: streamKey })).status).toBe(401);
    expect((await auth({ action: "read", path: `live/${stream.id}`, user: stream.playbackId })).status).toBe(401);
  });
});

describe("POST /internal/live/auth: the WebRTC relay", () => {
  it("reads the ingest path and publishes the WebRTC path with the read secret", async () => {
    const { stream } = await playingStream();

    const read = await auth({
      action: "read",
      path: `live/${stream.id}`,
      user: LIVE_RELAY_USER,
      password: READ_SECRET,
    });
    const publish = await auth({
      action: "publish",
      path: `webrtc/${stream.id}`,
      user: LIVE_RELAY_USER,
      password: READ_SECRET,
    });

    expect(read.status).toBe(200);
    expect(publish.status).toBe(200);
  });

  it("refuses a wrong secret, another user, a missing stream, and no read secret configured", async () => {
    const { stream } = await playingStream();
    const publish = (user: string, password: string, id = stream.id) =>
      auth({ action: "publish", path: `webrtc/${id}`, user, password });

    expect((await publish(LIVE_RELAY_USER, "w".repeat(40))).status).toBe(401);
    // The live worker reads; it never publishes.
    expect((await publish(LIVE_READER_USER, READ_SECRET)).status).toBe(401);
    expect((await publish(LIVE_RELAY_USER, READ_SECRET, generateId("ls"))).status).toBe(401);

    liveSettings.readSecret = undefined;
    expect((await publish(LIVE_RELAY_USER, READ_SECRET)).status).toBe(401);
  });

  it("still lets the live worker read the ingest path", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);

    const { status } = await auth({
      action: "read",
      path: `live/${stream.id}`,
      user: LIVE_READER_USER,
      password: READ_SECRET,
    });

    expect(status).toBe(200);
  });
});

describe("WebRTC viewer limits (LIVE-16)", () => {
  it("refuses an offer once the stream has LIVE_WEBRTC_MAX_VIEWERS viewers, without asking MediaMTX", async () => {
    const { stream } = await playingStream();
    const name = webrtcPath(stream.id);
    const max = liveSettings.webrtcMaxViewers;
    controlApi.paths.set(name, { name, online: true, onlineSince: null, source: null, readers: max, framesInError: 0 });

    const response = await offer(stream.playbackId);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: "This stream has as many WebRTC viewers as it may; play over HLS",
    });
    expect(mediaMtx.requests).toHaveLength(0);

    controlApi.paths.set(name, {
      name,
      online: true,
      onlineSince: null,
      source: null,
      readers: max - 1,
      framesInError: 0,
    });
    expect((await offer(stream.playbackId)).status).toBe(201);
  });

  it("allows 10 offers a minute from one address, then answers 429", async () => {
    const { stream } = await playingStream();

    for (let attempt = 0; attempt < 10; attempt++) expect((await offer(stream.playbackId)).status).toBe(201);
    const refused = await offer(stream.playbackId);

    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("60");
  });
});
