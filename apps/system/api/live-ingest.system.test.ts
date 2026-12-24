/**
 * Live ingest (L2): encoders push a generated stream to MediaMTX with the settings the API hands out,
 * over RTMP (FFmpeg), RTMP the way OBS joins its "Server" and "Stream Key" fields, and SRT. A valid
 * key connects the stream, a wrong key is refused, and the stream goes back to idle once the encoder
 * stops (after the reconnect window, when it has one).
 *
 * Live playback (L4): once the live worker turns a stream active, FFmpeg plays it as a viewer through
 * the API's playback URLs, public and signed, in both modes; after the stream the URLs answer that it
 * has ended.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { urls } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { parseJson, waitFor } from "../src/lib/http.ts";
import { LivePublisher, tryPublish, watchLive } from "../src/lib/live-publisher.ts";
import { Stack } from "../src/stack.ts";

const STATUS_TIMEOUT_MS = 60_000;

const CreatedStreamSchema = z.object({
  id: z.string(),
  status: z.string(),
  streamKey: z.string(),
  playbackId: z.string(),
  ingest: z.object({
    serverId: z.string(),
    rtmpUrl: z.string(),
    rtmpsUrl: z.string().nullable(),
    srtUrl: z.string(),
  }),
  publish: z.object({
    obsStreamKey: z.string(),
    rtmpPublishUrl: z.string(),
    rtmpsPublishUrl: z.string().nullable(),
    srtPublishUrl: z.string(),
  }),
});
type CreatedStream = z.infer<typeof CreatedStreamSchema>;

const PlaybackSchema = z.object({
  live: z.boolean(),
  liveStatus: z.string().nullable(),
  playbackUrl: z.string().nullable(),
  duration: z.number().nullable(),
  lastSessionEndedAt: z.string().nullable(),
});

const TokenSchema = z.object({ token: z.string() });

const SessionsSchema = z.object({
  sessions: z.array(z.object({ id: z.string(), endedAt: z.string().nullable(), endReason: z.string().nullable() })),
});

let tenant: Tenant;
/** Every stream key the suite used: none may show up in a log. */
const keys: string[] = [];

beforeAll(async () => {
  tenant = await newTenant("live");
});

async function createStream(
  name: string,
  reconnectWindowSeconds: number,
  settings: { visibility?: "public" | "private"; mode?: "standard" | "passthrough" } = {},
): Promise<CreatedStream> {
  const stream = await parseJson(
    await tenant.api.request("POST", "/api/v1/live-streams", { name, reconnectWindowSeconds, ...settings }),
    CreatedStreamSchema,
    "create a live stream",
  );
  keys.push(stream.streamKey);
  return stream;
}

async function statusOf(id: string): Promise<string> {
  const stream = await parseJson(
    await tenant.api.request("GET", `/api/v1/live-streams/${id}`),
    z.object({ status: z.string() }),
    "get the live stream",
  );
  return stream.status;
}

async function waitForStatus(id: string, status: string): Promise<void> {
  await waitFor(
    `live stream ${id} to be ${status}`,
    STATUS_TIMEOUT_MS,
    async () => ((await statusOf(id)) === status ? true : null),
    500,
  );
}

/**
 * Connected, or already active: the live worker turns a connected stream active as soon as its
 * first segments exist, which can beat the poll.
 */
async function waitUntilLive(id: string): Promise<void> {
  await waitFor(
    `live stream ${id} to be live`,
    STATUS_TIMEOUT_MS,
    async () => (["connected", "active"].includes(await statusOf(id)) ? true : null),
    500,
  );
}

async function sessionsOf(id: string) {
  const list = await parseJson(
    await tenant.api.request("GET", `/api/v1/live-streams/${id}/sessions`),
    SessionsSchema,
    "list the sessions",
  );
  return list.sessions;
}

/** What a viewer's player reads first: the public playback metadata (no API key). */
async function playbackOf(playbackId: string, token?: string) {
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  return parseJson(
    await fetch(`${urls.api}/api/v1/playback/${playbackId}${query}`),
    PlaybackSchema,
    "get the playback metadata",
  );
}

/** The stream key with its secret replaced: the right stream, the wrong secret. */
function wrongKey(stream: CreatedStream): string {
  return `${stream.id}_${"0".repeat(32)}`;
}

describe("live ingest", () => {
  it("advertises the addresses of the ingest server the stream is placed on", async () => {
    const stream = await createStream("Addresses", 0);

    expect(stream.status).toBe("idle");
    // The stack runs two ingest servers (compose/system.yml).
    const expected = {
      a: { serverId: "a", rtmpUrl: `${urls.rtmp}/live`, rtmpsUrl: null, srtUrl: urls.srt },
      b: { serverId: "b", rtmpUrl: `${urls.rtmpB}/live`, rtmpsUrl: null, srtUrl: urls.srtB },
    };
    expect([expected.a, expected.b]).toContainEqual(stream.ingest);
  });

  it("FFmpeg over RTMP: a valid key connects, the stream goes idle when the encoder stops", async () => {
    const stream = await createStream("FFmpeg RTMP", 0);

    const publisher = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp");
    try {
      await waitUntilLive(stream.id);
    } finally {
      await publisher.stop();
    }
    await waitForStatus(stream.id, "idle");

    const sessions = await sessionsOf(stream.id);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ endReason: "disconnected" });
    expect(sessions[0]?.endedAt).not.toBeNull();
  });

  it("FFmpeg over RTMP: a wrong key is refused and the stream stays idle", async () => {
    const stream = await createStream("FFmpeg RTMP wrong key", 0);
    const url = stream.publish.rtmpPublishUrl.replace(stream.streamKey, wrongKey(stream));

    const exitCode = await tryPublish(url, "rtmp");

    expect(exitCode).not.toBeNull();
    expect(exitCode).not.toBe(0);
    expect(await statusOf(stream.id)).toBe("idle");
    expect(await sessionsOf(stream.id)).toHaveLength(0);
  });

  it("OBS settings: connects, refuses a second encoder, and keeps the session through the reconnect window", async () => {
    const stream = await createStream("OBS", 3);
    // OBS publishes to "<Server>/<Stream Key>".
    const obsUrl = `${stream.ingest.rtmpUrl}/${stream.publish.obsStreamKey}`;
    expect(obsUrl).toBe(stream.publish.rtmpPublishUrl);

    const publisher = await LivePublisher.start(obsUrl, "rtmp");
    try {
      await waitUntilLive(stream.id);
      // The stream is already live: a second encoder with the same key is turned away.
      const second = await tryPublish(obsUrl, "rtmp");
      expect(second).not.toBeNull();
      expect(["connected", "active"]).toContain(await statusOf(stream.id));
    } finally {
      await publisher.stop();
    }

    await waitForStatus(stream.id, "disconnected");
    await waitForStatus(stream.id, "idle");
    const sessions = await sessionsOf(stream.id);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ endReason: "disconnected" });
  });

  it("FFmpeg over SRT: a valid key connects and a wrong key is refused", async () => {
    const stream = await createStream("FFmpeg SRT", 0);

    const refused = await tryPublish(stream.publish.srtPublishUrl.replace(stream.streamKey, wrongKey(stream)), "srt");
    expect(refused).not.toBeNull();
    expect(await statusOf(stream.id)).toBe("idle");

    const publisher = await LivePublisher.start(stream.publish.srtPublishUrl, "srt");
    try {
      await waitUntilLive(stream.id);
    } finally {
      await publisher.stop();
    }
    await waitForStatus(stream.id, "idle");
    expect(await sessionsOf(stream.id)).toHaveLength(1);
  });
});

describe("live playback", () => {
  it("a public standard stream plays through the API while active, then reads as ended", async () => {
    const stream = await createStream("Public playback", 0, { visibility: "public", mode: "standard" });

    const publisher = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp");
    try {
      await waitForStatus(stream.id, "active");
      const playback = await playbackOf(stream.playbackId);
      expect(playback).toMatchObject({ live: true, liveStatus: "active", duration: null, lastSessionEndedAt: null });
      expect(playback.playbackUrl).toBe(`${urls.api}/api/v1/playback/${stream.playbackId}/master.m3u8`);

      await watchLive(playback.playbackUrl ?? "");
    } finally {
      await publisher.stop();
    }

    await waitForStatus(stream.id, "idle");
    const ended = await playbackOf(stream.playbackId);
    expect(ended).toMatchObject({ liveStatus: "idle", playbackUrl: null });
    expect(ended.lastSessionEndedAt).not.toBeNull();
    // Viewers who were watching get the session's final playlists for a minute, finished with
    // #EXT-X-ENDLIST, so standard players end the stream instead of failing on a 404 (LIVE-14).
    const master = await fetch(`${urls.api}/api/v1/playback/${stream.playbackId}/master.m3u8`);
    expect(master.status).toBe(200);
    const rendition = (await master.text()).split("\n").find((line) => line.startsWith("http"));
    expect(rendition).toBeDefined();
    const media = await fetch(rendition ?? "");
    expect(media.status).toBe(200);
    expect((await media.text()).trimEnd().endsWith("#EXT-X-ENDLIST")).toBe(true);
  });

  it("a signed passthrough stream plays only with a playback token", async () => {
    const stream = await createStream("Signed playback", 0, { visibility: "private", mode: "passthrough" });
    const { token } = await parseJson(
      await tenant.api.request("POST", `/api/v1/live-streams/${stream.id}/playback-token`, {}),
      TokenSchema,
      "mint a playback token",
    );

    const publisher = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp");
    try {
      await waitForStatus(stream.id, "active");
      const master = `${urls.api}/api/v1/playback/${stream.playbackId}/master.m3u8`;
      expect((await fetch(master)).status).toBe(401);

      const playback = await playbackOf(stream.playbackId, token);
      expect(playback.playbackUrl).toBe(`${master}?token=${encodeURIComponent(token)}`);
      await watchLive(playback.playbackUrl ?? "");
    } finally {
      await publisher.stop();
    }
    await waitForStatus(stream.id, "idle");
  });
});

afterAll(async () => {
  // The secret part of a stream key must never reach MediaMTX's or the API's logs.
  const logs = await Stack.system().compose(["logs", "--no-color", "mediamtx", "mediamtx-b", "api"], { capture: true });
  for (const key of keys) {
    const secret = key.slice(key.lastIndexOf("_") + 1);
    expect(logs).not.toContain(secret);
  }
});
