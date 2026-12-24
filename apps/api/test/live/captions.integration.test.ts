import type { IngestServer } from "@server/live/ingest-servers";
import type { DeliveryConfig } from "@server/modules/v1/playback/delivery";
import { setAiConfig } from "@server/ai/config";
import { app } from "@server/app";
import { liveJobData } from "@server/live/ingest-sync";
import { moveLiveStream } from "@server/live/lifecycle";
import { deliveryConfig, setDeliveryConfig } from "@server/modules/v1/playback/delivery";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { redis } from "@vidcastx/redis";
import { FakeAiProviders } from "@vidcastx/testing/fake-ai";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";
import { FakeLiveWorker } from "./fake-live-worker";
import { insertLiveStream, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

const API = "http://localhost:4001/api/v1/playback";
const AI_OFF = { stt: null, llm: null, embeddings: null };

const worker = new FakeLiveWorker();
const providers = new FakeAiProviders();
beforeAll(async () => {
  await Promise.all([worker.start(), providers.start()]);
});
afterAll(async () => {
  await Promise.all([worker.stop(), providers.stop()]);
});
afterEach(() => {
  setAiConfig(AI_OFF);
});

const liveApi = api.v1["live-streams"];

function useSpeechToText(): void {
  setAiConfig(providers.config({ llm: false, embeddings: false }));
}

describe("turning live captions on", () => {
  it("is off by default", async () => {
    useSpeechToText();
    const { headers } = await createSession();
    const { data, status } = await liveApi.post({ name: "Keynote" }, { headers });
    expect(status).toBe(200);
    expect(data).toMatchObject({ liveCaptions: false, liveCaptionsLanguage: "en" });
  });

  it("takes the setting and a language when speech-to-text is configured", async () => {
    useSpeechToText();
    const { headers } = await createSession();
    const created = await liveApi.post(
      { name: "Keynote", liveCaptions: true, liveCaptionsLanguage: "es" },
      { headers },
    );
    expect(created.status).toBe(200);
    expect(created.data).toMatchObject({ liveCaptions: true, liveCaptionsLanguage: "es" });

    const updated = await liveApi({ id: created.data?.id ?? "" }).patch({ liveCaptions: false }, { headers });
    expect(updated.data).toMatchObject({ liveCaptions: false, liveCaptionsLanguage: "es" });
  });

  it("takes the organization's default when the request does not say", async () => {
    useSpeechToText();
    const { headers } = await createSession();
    await api.v1.organization.settings.patch({ liveCaptionsEnabled: true, liveLatency: "low" }, { headers });

    const captioned = await liveApi.post({ name: "Keynote" }, { headers });
    expect(captioned.data).toMatchObject({ liveCaptions: true, latency: "standard" });
    const declined = await liveApi.post({ name: "Keynote", liveCaptions: false }, { headers });
    expect(declined.data).toMatchObject({ liveCaptions: false, latency: "low" });
    const lowLatency = await liveApi.post({ name: "Keynote", latency: "low" }, { headers });
    expect(lowLatency.data).toMatchObject({ liveCaptions: false, latency: "low" });

    setAiConfig(AI_OFF);
    const unconfigured = await liveApi.post({ name: "Keynote" }, { headers });
    expect(unconfigured.data).toMatchObject({ liveCaptions: false, latency: "low" });
    const refused = await api.v1.organization.settings.patch({ liveCaptionsEnabled: true }, { headers });
    expect(refused.status).toBe(400);
  });

  it("is refused without a speech-to-text provider, on create and on update", async () => {
    const { headers } = await createSession();
    const refused = await liveApi.post({ name: "Keynote", liveCaptions: true }, { headers });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.error?.value)).toContain("speech-to-text");

    const created = await liveApi.post({ name: "Keynote" }, { headers });
    const item = liveApi({ id: created.data?.id ?? "" });
    expect((await item.patch({ liveCaptions: true }, { headers })).status).toBe(400);
    // Other changes, and turning them off, still work.
    expect((await item.patch({ liveCaptions: false, name: "Renamed" }, { headers })).status).toBe(200);
  });

  it("is refused together with low latency, on create and on update", async () => {
    useSpeechToText();
    const { headers } = await createSession();
    const refused = await liveApi.post({ name: "Keynote", liveCaptions: true, latency: "low" }, { headers });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.error?.value)).toContain("standard latency");

    const captioned = await liveApi.post({ name: "Keynote", liveCaptions: true }, { headers });
    expect((await liveApi({ id: captioned.data?.id ?? "" }).patch({ latency: "low" }, { headers })).status).toBe(400);

    const lowLatency = await liveApi.post({ name: "Keynote", latency: "low" }, { headers });
    const item = liveApi({ id: lowLatency.data?.id ?? "" });
    expect((await item.patch({ liveCaptions: true }, { headers })).status).toBe(400);
    // Switching both in one request works: the stream ends up with captions at standard latency.
    const switched = await item.patch({ liveCaptions: true, latency: "standard" }, { headers });
    expect(switched.status).toBe(200);
    expect(switched.data).toMatchObject({ liveCaptions: true, latency: "standard" });
  });

  it("rejects a language that is not an ISO 639-1 code", async () => {
    useSpeechToText();
    const { headers } = await createSession();
    const { status } = await liveApi.post({ name: "Keynote", liveCaptionsLanguage: "english" }, { headers });
    expect(status).toBe(400);
  });
});

describe("the live worker's job", () => {
  const stream = {
    id: "ls_1",
    orgId: "org_1",
    status: "connected" as const,
    mode: "standard" as const,
    reconnectWindowSeconds: 60,
    liveCaptions: true,
    liveCaptionsLanguage: "de",
    dvrWindowSeconds: 0,
    statusChangedAt: new Date(),
    ingestServerId: "eu-1",
  };
  const session = { id: "lss_1", connections: 2, latency: "standard" as const };
  const server: IngestServer = {
    id: "eu-1",
    rtmp: "rtmp://eu-1.example.test/live",
    rtmps: null,
    srt: "srt://eu-1.example.test:8890",
    apiUrl: "http://mediamtx-eu-1:9997",
    rtsp: { host: "mediamtx-eu-1", port: 8554 },
    hls: { url: "http://mediamtx-eu-1:8888", port: 8888 },
    webrtcUrl: null,
    down: false,
  };

  it("asks for captions in the stream's language", () => {
    expect(liveJobData(stream, server, session, true)).toEqual({
      streamId: "ls_1",
      sessionId: "lss_1",
      connection: 2,
      orgId: "org_1",
      mode: "standard",
      latency: "standard",
      ingest: { serverId: "eu-1", host: "mediamtx-eu-1", rtspPort: 8554, hlsPort: 8888 },
      dvrWindowSeconds: 0,
      captions: { language: "de" },
    });
  });

  it("leaves them out when the stream has them off, or speech-to-text is gone", () => {
    expect(liveJobData({ ...stream, liveCaptions: false }, server, session, true)).not.toHaveProperty("captions");
    expect(liveJobData(stream, server, session, false)).not.toHaveProperty("captions");
  });

  it("leaves them out of a low-latency session, which writes no segments of its own to transcribe", () => {
    expect(liveJobData(stream, server, { ...session, latency: "low" }, true)).not.toHaveProperty("captions");
  });
});

// --- playback ------------------------------------------------------------------------------------------------

const MASTER = `#EXTM3U
#EXT-X-VERSION:6
#EXT-X-STREAM-INF:BANDWIDTH=2928000,RESOLUTION=1280x720
720p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1496000,RESOLUTION=854x480
480p.m3u8
`;

/** The worker's live captions playlist, listing caption segments that start at these video segments. */
function captionsPlaylist(sessionId: string, firsts: number[]): string {
  const entries = firsts.flatMap((first) => [
    `#EXT-X-PROGRAM-DATE-TIME:${new Date(Date.parse("2026-12-09T10:00:00.000Z") + first * 2000).toISOString()}`,
    "#EXTINF:6.000,",
    `${sessionId}_captions_${String(first).padStart(5, "0")}.vtt`,
  ]);
  return ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-TARGETDURATION:6", "#EXT-X-MEDIA-SEQUENCE:0", ...entries, ""].join(
    "\n",
  );
}

const VTT = "WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:126000,LOCAL:00:00:00.000\n\n00:00:00.400 --> 00:00:02.600\nWelcome\n";

function get(path: string): Promise<Response> {
  return app.handle(new Request(`${API}/${path}`));
}

/** An active stream; with `captions`, live captions on in English and the worker writing them. */
async function activeStream(options: {
  visibility?: "public" | "private";
  captions: boolean;
  written?: boolean;
  dvrWindowSeconds?: number;
}) {
  const session = await createSession();
  const stream = await insertLiveStream(session.orgId, {
    visibility: options.visibility ?? "public",
    liveCaptions: options.captions,
    dvrWindowSeconds: options.dvrWindowSeconds ?? 0,
  });
  const connected = await moveLiveStream(stream.id, "connected");
  if (!connected.ok || !connected.openedSession) throw new Error("the fixture stream did not connect");
  const active = await moveLiveStream(stream.id, "active");
  if (!active.ok) throw new Error("the fixture stream did not go active");

  const sessionId = connected.openedSession.id;
  worker.playlist(stream.id, "index.m3u8", MASTER);
  if (options.written ?? true) {
    worker.playlist(stream.id, "captions.m3u8", captionsPlaylist(sessionId, [0]));
    worker.vtt(stream.id, `${sessionId}_captions_00000.vtt`, VTT);
  }
  await worker.own(stream.id);
  return { stream, sessionId, playbackId: stream.playbackId };
}

/** Forget the second-long playlist cache, as if a second had passed. */
async function aSecondLater(streamId: string): Promise<void> {
  await redis.del(`playback:live-playlist:${streamId}:captions.m3u8`);
}

describe("live captions in playback", () => {
  it("offers a subtitles rendition in the master playlist", async () => {
    const { playbackId } = await activeStream({ captions: true });

    const master = await get(`${playbackId}/master.m3u8`);
    expect(master.status).toBe(200);
    const text = await master.text();
    expect(text).toContain(
      `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Live captions",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,URI="${API}/${playbackId}/subtitles/en.m3u8"`,
    );
    expect(text).toContain(`#EXT-X-STREAM-INF:BANDWIDTH=2928000,RESOLUTION=1280x720,SUBTITLES="subs"\n`);
  });

  it("shows captions appearing in the subtitles playlist as the worker writes them", async () => {
    const { stream, sessionId, playbackId } = await activeStream({ captions: true });

    const first = await get(`${playbackId}/subtitles/en.m3u8`);
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toContain("application/vnd.apple.mpegurl");
    expect(first.headers.get("cache-control")).toBe("public, max-age=1");
    const firstText = await first.text();
    const segmentUrl = `${API}/${playbackId}/segments/public/${sessionId}/${sessionId}_captions_00000.vtt`;
    expect(firstText).toContain(`\n${segmentUrl}\n`);
    expect(firstText).toContain("#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:00.000Z");

    // The worker publishes the next chunk.
    worker.playlist(stream.id, "captions.m3u8", captionsPlaylist(sessionId, [0, 3]));
    worker.vtt(stream.id, `${sessionId}_captions_00003.vtt`, VTT);
    await aSecondLater(stream.id);
    const second = await (await get(`${playbackId}/subtitles/en.m3u8`)).text();
    expect(second).toContain(`/segments/public/${sessionId}/${sessionId}_captions_00003.vtt\n`);

    const vtt = await get(`${playbackId}/segments/public/${sessionId}/${sessionId}_captions_00003.vtt`);
    expect(vtt.status).toBe(200);
    expect(vtt.headers.get("content-type")).toBe("text/vtt; charset=utf-8");
    expect(vtt.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await vtt.text()).toBe(VTT);
  });

  it("serves the whole DVR window of captions, so viewers who seek back keep them", async () => {
    // 10 minutes of DVR: the worker lists 101 caption segments of 6 s.
    const { stream, sessionId, playbackId } = await activeStream({ captions: true, dvrWindowSeconds: 600 });
    const firsts = Array.from({ length: 101 }, (_, index) => index * 3);
    worker.playlist(stream.id, "captions.m3u8", captionsPlaylist(sessionId, firsts));
    worker.vtt(stream.id, `${sessionId}_captions_00000.vtt`, VTT);
    await aSecondLater(stream.id);

    const text = await (await get(`${playbackId}/subtitles/en.m3u8`)).text();
    const segments = text.split("\n").filter((line) => line.endsWith(".vtt"));
    expect(segments).toHaveLength(101);
    expect(segments[0]).toBe(`${API}/${playbackId}/segments/public/${sessionId}/${sessionId}_captions_00000.vtt`);
    expect(segments.at(-1)).toBe(`${API}/${playbackId}/segments/public/${sessionId}/${sessionId}_captions_00300.vtt`);
    expect(text).toContain("#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:10:00.000Z");

    // The oldest caption segment of the window is still served.
    const oldest = await get(`${playbackId}/segments/public/${sessionId}/${sessionId}_captions_00000.vtt`);
    expect(oldest.status).toBe(200);
    expect(await oldest.text()).toBe(VTT);
  });

  it("offers nothing until the worker writes captions, or when the stream has them off", async () => {
    const pending = await activeStream({ captions: true, written: false });
    expect(await (await get(`${pending.playbackId}/master.m3u8`)).text()).not.toContain("TYPE=SUBTITLES");
    expect((await get(`${pending.playbackId}/subtitles/en.m3u8`)).status).toBe(404);

    const off = await activeStream({ captions: false });
    expect(await (await get(`${off.playbackId}/master.m3u8`)).text()).not.toContain("TYPE=SUBTITLES");
    expect((await get(`${off.playbackId}/subtitles/en.m3u8`)).status).toBe(404);
  });

  it("serves the captions playlist only as subtitles, in the stream's language", async () => {
    const { playbackId } = await activeStream({ captions: true });
    expect((await get(`${playbackId}/captions.m3u8`)).status).toBe(404);
    expect((await get(`${playbackId}/subtitles/fr.m3u8`)).status).toBe(404);
    expect((await get(`${playbackId}/subtitles/en.vtt`)).status).toBe(404);
  });

  it("answers 404 once the stream is no longer live", async () => {
    const { stream, playbackId } = await activeStream({ captions: true });
    await moveLiveStream(stream.id, "idle", { endReason: "disconnected" });
    expect((await get(`${playbackId}/subtitles/en.m3u8`)).status).toBe(404);
  });

  it("carries the token of a signed stream on the subtitles playlist and every caption segment", async () => {
    const { playbackId, sessionId } = await activeStream({ captions: true, visibility: "private" });
    const { token } = await signPlaybackToken(playbackId, 600);
    const query = `?token=${encodeURIComponent(token)}`;

    expect((await get(`${playbackId}/subtitles/en.m3u8`)).status).toBe(401);
    const master = await (await get(`${playbackId}/master.m3u8${query}`)).text();
    expect(master).toContain(`URI="${API}/${playbackId}/subtitles/en.m3u8${query}"`);

    const subtitles = await get(`${playbackId}/subtitles/en.m3u8${query}`);
    expect(subtitles.headers.get("cache-control")).toBe("private, no-store");
    const path = `${playbackId}/segments/signed/${sessionId}/${sessionId}_captions_00000.vtt`;
    expect(await subtitles.text()).toContain(`\n${API}/${path}${query}\n`);

    expect((await get(path)).status).toBe(401);
    const vtt = await get(`${path}${query}`);
    expect(vtt.status).toBe(200);
    expect(vtt.headers.get("cache-control")).toMatch(/^private, max-age=\d+$/);
  });

  describe("with CDN delivery", () => {
    const original = deliveryConfig();
    afterEach(() => {
      setDeliveryConfig(original);
    });

    it("points caption segments at the CDN, which fetches them from the API", async () => {
      const cdn: DeliveryConfig = { mode: "cdn", cdnUrl: "https://cdn.test", edgeAuth: { kind: "none" } };
      setDeliveryConfig(cdn);
      const { playbackId, sessionId } = await activeStream({ captions: true });

      const subtitles = await (await get(`${playbackId}/subtitles/en.m3u8`)).text();
      const path = `${playbackId}/segments/public/${sessionId}/${sessionId}_captions_00000.vtt`;
      expect(subtitles).toContain(`\nhttps://cdn.test/api/v1/playback/${path}\n`);

      const atOrigin = await get(path);
      expect(atOrigin.status).toBe(200);
      expect(atOrigin.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    });
  });
});
