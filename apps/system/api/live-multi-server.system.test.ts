/**
 * More than one live server (L14): the system stack runs two ingest servers, `a` (`mediamtx`) and
 * `b` (`mediamtx-b`), and two live workers (compose/system.yml). The API places streams on both and
 * hands out each one's own address; an encoder is refused on the other server. Two streams on
 * different servers run at once, and both play through the API: whichever worker picks a session up
 * reads it from the server its job names, and playback is proxied from the worker that owns it.
 * Each server records to a volume only its own worker shares, and that worker saves the recording.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { urls } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { parseJson, waitFor } from "../src/lib/http.ts";
import { LivePublisher, tryPublish, watchLive } from "../src/lib/live-publisher.ts";
import { Stack } from "../src/stack.ts";

const STATUS_TIMEOUT_MS = 90_000;

const StreamSchema = z.object({
  id: z.string(),
  status: z.string(),
  streamKey: z.string(),
  playbackId: z.string(),
  ingest: z.object({ serverId: z.string(), rtmpUrl: z.string(), srtUrl: z.string() }),
  publish: z.object({ rtmpPublishUrl: z.string(), srtPublishUrl: z.string() }),
});
type Stream = z.infer<typeof StreamSchema>;

const PlaybackSchema = z.object({ liveStatus: z.string().nullable(), playbackUrl: z.string().nullable() });

/** The address encoders get from each server (compose/system.yml). */
const SERVERS: Record<string, { rtmp: string; srt: string }> = {
  a: { rtmp: urls.rtmp, srt: urls.srt },
  b: { rtmp: urls.rtmpB, srt: urls.srtB },
};

let tenant: Tenant;
const keys: string[] = [];
/** A stream placed on each server, shared by the tests (an organization may have 10 streams). */
let streams: { a: Stream; b: Stream };

beforeAll(async () => {
  tenant = await newTenant("live-multi");
  streams = await oneStreamPerServer();
});

async function createStream(name: string, mode: "standard" | "passthrough"): Promise<Stream> {
  const stream = await parseJson(
    await tenant.api.request("POST", "/api/v1/live-streams", {
      name,
      mode,
      visibility: "public",
      reconnectWindowSeconds: 0,
      recordingEnabled: true,
    }),
    StreamSchema,
    "create a live stream",
  );
  keys.push(stream.streamKey);
  return stream;
}

/**
 * One stream on each server. Placement picks the least loaded server and the other suites create
 * streams at the same time, so create until both servers have one.
 */
async function oneStreamPerServer(): Promise<{ a: Stream; b: Stream }> {
  const placed = new Map<string, Stream>();
  for (let attempt = 0; attempt < 8 && placed.size < 2; attempt++) {
    const stream = await createStream(`Multi ${String(attempt)}`, attempt % 2 === 0 ? "standard" : "passthrough");
    if (!placed.has(stream.ingest.serverId)) placed.set(stream.ingest.serverId, stream);
  }
  const a = placed.get("a");
  const b = placed.get("b");
  if (!a || !b) throw new Error(`streams landed only on ${[...placed.keys()].join(", ")}`);
  return { a, b };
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

async function playbackUrlOf(playbackId: string): Promise<string> {
  const playback = await parseJson(
    await fetch(`${urls.api}/api/v1/playback/${playbackId}`),
    PlaybackSchema,
    "get the playback metadata",
  );
  expect(playback.liveStatus).toBe("active");
  if (playback.playbackUrl === null) throw new Error(`${playbackId} has no playback URL while active`);
  return playback.playbackUrl;
}

const SessionsSchema = z.object({ sessions: z.array(z.object({ recordingVideoId: z.string().nullable() })) });

/** The live worker sharing each server's recordings volume (compose/live-servers.yml). */
const WORKER_OF_SERVER: Record<string, string> = { a: "live-worker", b: "live-worker-b" };

/** Whether a worker's recordings volume holds segments of the stream. */
async function recordsOn(worker: string, streamId: string): Promise<boolean> {
  const output = await Stack.system().compose(
    ["exec", "-T", worker, "sh", "-c", `ls -1 /var/lib/vidcastx-recordings/live/${streamId} 2>/dev/null || true`],
    { capture: true },
  );
  return output.split("\n").some((line) => line.endsWith(".mp4"));
}

/** The video the stream's one session recording became. */
async function recordingOf(streamId: string): Promise<string> {
  const { sessions } = await parseJson(
    await tenant.api.request("GET", `/api/v1/live-streams/${streamId}/sessions`),
    SessionsSchema,
    "list the sessions",
  );
  expect(sessions).toHaveLength(1);
  const videoId = sessions[0]?.recordingVideoId ?? null;
  if (videoId === null) throw new Error(`the session of ${streamId} has no recording`);
  return videoId;
}

/** The RTMP URL of `stream` on the other server: the same path and key, another host. */
function onOtherServer(stream: Stream, other: string): string {
  const own = SERVERS[stream.ingest.serverId];
  const target = SERVERS[other];
  if (!own || !target) throw new Error(`unknown ingest server ${stream.ingest.serverId} or ${other}`);
  return stream.publish.rtmpPublishUrl.replace(own.rtmp, target.rtmp);
}

describe("live on two ingest servers and two workers", () => {
  it("places streams on both servers and hands out each server's addresses", async () => {
    const { a, b } = streams;

    expect(a.ingest).toMatchObject({ rtmpUrl: `${urls.rtmp}/live`, srtUrl: urls.srt });
    expect(b.ingest).toMatchObject({ rtmpUrl: `${urls.rtmpB}/live`, srtUrl: urls.srtB });
    expect(a.publish.rtmpPublishUrl.startsWith(`${urls.rtmp}/live/${a.id}?pass=`)).toBe(true);
    expect(b.publish.srtPublishUrl.startsWith(`${urls.srtB}?streamid=publish:live/${b.id}::`)).toBe(true);

    // Placement is sticky: reading the stream again gives the same server.
    const again = await parseJson(
      await tenant.api.request("GET", `/api/v1/live-streams/${b.id}`),
      z.object({ ingest: z.object({ serverId: z.string() }) }),
      "get the live stream",
    );
    expect(again.ingest.serverId).toBe("b");
  });

  it("refuses an encoder on a server its stream is not placed on", async () => {
    const { a } = streams;

    const exitCode = await tryPublish(onOtherServer(a, "b"), "rtmp");

    expect(exitCode).not.toBeNull();
    expect(await statusOf(a.id)).toBe("idle");
  });

  it("runs a stream on each server at once, and both play through the API", async () => {
    const { a, b } = streams;

    const publishers = await Promise.all([
      LivePublisher.start(a.publish.rtmpPublishUrl, "rtmp"),
      LivePublisher.start(b.publish.srtPublishUrl, "srt"),
    ]);
    try {
      await Promise.all([waitForStatus(a.id, "active"), waitForStatus(b.id, "active")]);
      const [playA, playB] = await Promise.all([playbackUrlOf(a.playbackId), playbackUrlOf(b.playbackId)]);
      await Promise.all([watchLive(playA), watchLive(playB)]);

      // Each server records to its own volume: the segments are next to that server's worker only.
      for (const [stream, other] of [
        [a, b],
        [b, a],
      ] as const) {
        const own = WORKER_OF_SERVER[stream.ingest.serverId] ?? "";
        const elsewhere = WORKER_OF_SERVER[other.ingest.serverId] ?? "";
        await waitFor(`${stream.id} recorded on ${own}`, STATUS_TIMEOUT_MS, async () =>
          (await recordsOn(own, stream.id)) ? true : null,
        );
        expect(await recordsOn(elsewhere, stream.id)).toBe(false);
      }
    } finally {
      await Promise.all(publishers.map((publisher) => publisher.stop()));
    }

    await Promise.all([waitForStatus(a.id, "idle"), waitForStatus(b.id, "idle")]);
  });

  it("saves each server's recording as a ready video, from that server's worker", async () => {
    const { a, b } = streams;

    // The previous test ended both sessions; each server's worker joins and uploads its own recording.
    const videos = await Promise.all([recordingOf(a.id), recordingOf(b.id)]);
    const ready = await Promise.all(videos.map((videoId) => tenant.api.waitUntilReady(videoId)));

    expect(ready.map((video) => video.id)).toEqual(videos);
    // Uploaded, so each worker deleted its segments.
    expect(await recordsOn("live-worker", a.id)).toBe(false);
    expect(await recordsOn("live-worker-b", b.id)).toBe(false);
  });
});

afterAll(async () => {
  const logs = await Stack.system().compose(
    ["logs", "--no-color", "mediamtx", "mediamtx-b", "live-worker", "live-worker-b", "api"],
    { capture: true },
  );
  // Which worker ran which session, for the record: either worker may take either server's stream.
  const runs = logs.split("\n").filter((line) => line.includes("[live ls_") && line.endsWith(" active"));
  console.warn(`live sessions that went active:\n${runs.join("\n")}`);
  for (const key of keys) {
    const secret = key.slice(key.lastIndexOf("_") + 1);
    expect(logs).not.toContain(secret);
  }
});
