/**
 * Live recordings (L7): MediaMTX records every live stream whose session records (and nothing else), and when a session ends the live worker
 * joins its segments and uploads them as a video, which the transcoder turns `ready` like any upload.
 * An encoder that drops and returns within the reconnect window continues the same session and the
 * same recording; one that returns after it starts a new session, with its own recording.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { urls } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { firstUri, parseJson, waitFor } from "../src/lib/http.ts";
import { LivePublisher } from "../src/lib/live-publisher.ts";
import { Stack } from "../src/stack.ts";

const STATUS_TIMEOUT_MS = 60_000;
/** How long each part of a stream runs once it is live, so the recording has some length. */
const LIVE_SECONDS = 6;

const CreatedStreamSchema = z.object({
  id: z.string(),
  ingest: z.object({ serverId: z.string() }),
  publish: z.object({ rtmpPublishUrl: z.string() }),
});
type CreatedStream = z.infer<typeof CreatedStreamSchema>;

const SessionsSchema = z.object({
  sessions: z.array(
    z.object({
      id: z.string(),
      endedAt: z.string().nullable(),
      endReason: z.string().nullable(),
      recordingVideoId: z.string().nullable(),
    }),
  ),
});

const PlaybackSchema = z.object({ status: z.literal("ready"), playbackUrl: z.string(), duration: z.number() });

let tenant: Tenant;

beforeAll(async () => {
  tenant = await newTenant("live-recording");
});

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function createStream(
  name: string,
  reconnectWindowSeconds: number,
  recordingEnabled = true,
): Promise<CreatedStream> {
  return parseJson(
    await tenant.api.request("POST", "/api/v1/live-streams", {
      name,
      reconnectWindowSeconds,
      visibility: "public",
      recordingEnabled,
    }),
    CreatedStreamSchema,
    "create a live stream",
  );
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

async function sessionsOf(id: string) {
  const list = await parseJson(
    await tenant.api.request("GET", `/api/v1/live-streams/${id}/sessions`),
    SessionsSchema,
    "list the sessions",
  );
  return list.sessions;
}

/**
 * Publish until the stream is active, keep it live for `LIVE_SECONDS`, then drop the encoder.
 * `whileLive` runs just before the drop.
 */
async function streamFor(stream: CreatedStream, whileLive?: () => Promise<void>): Promise<void> {
  const publisher = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp");
  try {
    await waitForStatus(stream.id, "active");
    await sleep(LIVE_SECONDS * 1000);
    await whileLive?.();
  } finally {
    await publisher.stop();
  }
}

/** The video a session's recording became, once it is ready. */
async function readyRecording(recordingVideoId: string | null) {
  expect(recordingVideoId).toMatch(/^vid_/);
  return tenant.api.waitUntilReady(recordingVideoId ?? "");
}

/** Play a ready video through the public playback URLs: metadata, master and rendition playlists, a segment. */
async function play(playbackId: string): Promise<z.infer<typeof PlaybackSchema>> {
  const metadata = await parseJson(
    await fetch(`${urls.api}/api/v1/playback/${playbackId}`),
    PlaybackSchema,
    "playback metadata of the recording",
  );
  const master = await (await fetch(metadata.playbackUrl)).text();
  expect(master.startsWith("#EXTM3U")).toBe(true);
  const renditionUrl = new URL(firstUri(master), metadata.playbackUrl);
  const rendition = await fetch(renditionUrl);
  expect(rendition.status).toBe(200);
  const segment = await fetch(new URL(firstUri(await rendition.text()), renditionUrl));
  expect(segment.status).toBe(200);
  expect((await segment.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  return metadata;
}

/** The live worker sharing each ingest server's recordings volume (compose/live-servers.yml). */
const WORKER_OF_SERVER: Record<string, string> = { a: "live-worker", b: "live-worker-b", default: "live-worker" };

/** The recorded segments left for a stream on the volume of its ingest server's live worker. */
async function segmentsLeft(stream: CreatedStream): Promise<string[]> {
  const worker = WORKER_OF_SERVER[stream.ingest.serverId];
  if (worker === undefined) throw new Error(`no live worker for ingest server ${stream.ingest.serverId}`);
  const output = await Stack.system().compose(
    ["exec", "-T", worker, "sh", "-c", `ls -1 /var/lib/vidcastx-recordings/live/${stream.id} 2>/dev/null || true`],
    { capture: true },
  );
  return output.split("\n").filter((line) => line.endsWith(".mp4"));
}

describe("live recording", () => {
  it("ends a stream, and its recording becomes a ready video that plays", async () => {
    const stream = await createStream("Recorded", 0);

    let recordedWhileLive: string[] = [];
    await streamFor(stream, async () => {
      recordedWhileLive = await segmentsLeft(stream);
    });
    await waitForStatus(stream.id, "idle");
    expect(recordedWhileLive.length).toBeGreaterThan(0);

    const sessions = await sessionsOf(stream.id);
    expect(sessions).toHaveLength(1);
    const video = await readyRecording(sessions[0]?.recordingVideoId ?? null);
    expect(video.title.startsWith("Recorded · ")).toBe(true);
    expect(video.visibility).toBe("public");

    const playback = await play(video.playbackId);
    expect(playback.duration).toBeGreaterThanOrEqual(LIVE_SECONDS - 1);
    // Uploaded, so the worker deleted the segments.
    expect(await segmentsLeft(stream)).toEqual([]);
  });

  it("writes nothing to disk for a stream with recording off, and makes no video", async () => {
    const stream = await createStream("Not recorded", 0, false);

    let recordedWhileLive: string[] = ["not checked"];
    await streamFor(stream, async () => {
      recordedWhileLive = await segmentsLeft(stream);
    });
    await waitForStatus(stream.id, "idle");

    expect(recordedWhileLive).toEqual([]);
    const sessions = await sessionsOf(stream.id);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.recordingVideoId).toBeNull();
  });

  it("keeps one session and one recording when the encoder returns within the reconnect window", async () => {
    const stream = await createStream("Reconnects in time", 60);

    await streamFor(stream);
    await waitForStatus(stream.id, "disconnected");
    await streamFor(stream);
    await waitForStatus(stream.id, "disconnected");
    // End the session now rather than waiting out the window.
    const completed = await tenant.api.request("POST", `/api/v1/live-streams/${stream.id}/complete`);
    expect(completed.status).toBe(200);

    const sessions = await sessionsOf(stream.id);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ endReason: "completed" });
    const video = await readyRecording(sessions[0]?.recordingVideoId ?? null);
    // Both parts, joined into one video.
    const playback = await play(video.playbackId);
    expect(playback.duration).toBeGreaterThanOrEqual(2 * LIVE_SECONDS - 1);
  });

  it("opens a second session, with its own recording, when the encoder returns after the window", async () => {
    const stream = await createStream("Returns too late", 2);

    await streamFor(stream);
    await waitForStatus(stream.id, "idle");
    await streamFor(stream);
    await waitForStatus(stream.id, "idle");

    const sessions = await sessionsOf(stream.id);
    expect(sessions).toHaveLength(2);
    const [second, first] = sessions;
    expect(first?.recordingVideoId).not.toBe(second?.recordingVideoId);
    const videos = await Promise.all([
      readyRecording(first?.recordingVideoId ?? null),
      readyRecording(second?.recordingVideoId ?? null),
    ]);
    for (const video of videos) {
      const playback = await play(video.playbackId);
      expect(playback.duration).toBeGreaterThanOrEqual(LIVE_SECONDS - 1);
      expect(playback.duration).toBeLessThan(2 * LIVE_SECONDS + 10);
    }
  });
});
