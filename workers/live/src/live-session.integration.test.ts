import { execFile, spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { LiveJobData } from "@vidcastx/queue/types";
import type { FetchServer } from "@vidcastx/testing/http-server";
import type { StartedTestContainer } from "testcontainers";
import { GenericContainer, Wait } from "testcontainers";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { MachineClient } from "@vidcastx/m2m";
import { Queue, QueueEvents, Worker } from "@vidcastx/queue";
import { LIVE_ENDED_CHANNEL, liveEndedKey, liveJobId, liveOwnerKey } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";
import { FakeAiProviders } from "@vidcastx/testing/fake-ai";
import { startFetchServer } from "@vidcastx/testing/http-server";
import { fileRedisConnection } from "@vidcastx/testing/redis";
import { startHealthServer } from "@vidcastx/worker-kit/health";

import type { ChunkReport } from "./captions/live-captions";
import type { LiveWorkerDeps } from "./live-session";
import { createLiveApi } from "./api";
import { CAPTIONS_PLAYLIST } from "./captions/live-captions";
import { createTranscriber } from "./captions/stt";
import { liveInputUrl, liveRenditionUrl } from "./ffmpeg/live-args";
import { spawnFfmpeg } from "./ffmpeg/process";
import { LiveFiles } from "./live-files";
import { createLiveProcessor, runLiveSession } from "./live-session";
import { PRUNE_MARGIN_SEGMENTS } from "./segment-pruner";
import { EndAnnouncements } from "./session-end";
import { sampleHealth, StreamHealthMonitor } from "./stream-health";

const run = promisify(execFile);

// Real FFmpeg encoding live, next to a real publisher, on a shared CI runner.
vi.setConfig({ testTimeout: 180_000 });

/** Pinned like every tool image (decisions.md): the same build ingest runs in docker-compose.prod.yml. */
const MEDIAMTX_IMAGE =
  "bluenviron/mediamtx:1.21.4-ffmpeg@sha256:1fa0abbefb6f181bf0da075c65a75505ee43bb9996e4a4b5fd30a4ab7dea01e6";
const RTSP_PORT = 8554;
const HLS_PORT = 8888;
const READ_SECRET = "test-read-secret";
const PUBLISH_SECRET = "test-publish-secret";
const CLIENT_ID = "worker-live";
const CLIENT_SECRET = "test-live-worker-secret";
const ACCESS_TOKEN = "test-access-token";

/**
 * RTSP, with two users: the publisher (standing in for OBS) and the live worker, which may read
 * and, for low latency, publish its renditions back (live/<id>/<rendition>) — the access ingest
 * gives it. Low-Latency HLS as mediamtx.yml sets it up, read with the CDN secret.
 */
const MEDIAMTX_CONFIG = `
api: false
metrics: false
playback: false
rtsp: true
rtspTransports: [tcp]
rtspEncryption: "no"
rtspAuthMethods: [basic]
rtmp: false
hls: true
hlsAddress: :${String(HLS_PORT)}
hlsVariant: lowLatency
hlsAlwaysRemux: false
hlsPartDuration: 200ms
hlsSegmentDuration: 1s
hlsSegmentCount: 7
hlsCDNSecret: ${READ_SECRET}
webrtc: false
srt: false
authInternalUsers:
  - user: publisher
    pass: ${PUBLISH_SECRET}
    ips: []
    permissions:
      - action: publish
  - user: live-worker
    pass: ${READ_SECRET}
    ips: []
    permissions:
      - action: read
      - action: publish
        path: "~^live/[^/]+/[0-9a-z]+$"
paths:
  all_others:
`;

// --- the fake API --------------------------------------------------------------------------------------------

interface Report {
  sessionId: string;
  kind: "active" | "errored";
  reason?: string;
}

const ErroredSchema = z.object({ reason: z.string() });

/** The token exchange and the live worker's two session reports. */
class FakeApi {
  readonly reports: Report[] = [];
  private server: FetchServer | undefined;

  get url(): string {
    if (!this.server) throw new Error("the fake API is not started");
    return this.server.url;
  }

  async start(): Promise<void> {
    this.server = await startFetchServer((request) => this.handle(request));
  }

  async stop(): Promise<void> {
    await this.server?.close();
  }

  reportsFor(sessionId: string): Report[] {
    return this.reports.filter((report) => report.sessionId === sessionId);
  }

  private async handle(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/internal/token") return Response.json({ access_token: ACCESS_TOKEN, expires_in: 3600 });
    // No simulcast here (simulcast.integration.test.ts covers it).
    if (pathname.endsWith("/simulcast-targets")) return Response.json({ ended: false, targets: [] });
    const match = /^\/api\/internal\/live\/sessions\/([^/]+)\/(active|errored)$/.exec(pathname);
    const [, sessionId, kind] = match ?? [];
    if (request.method !== "POST" || sessionId === undefined || (kind !== "active" && kind !== "errored")) {
      return new Response("not found", { status: 404 });
    }
    if (request.headers.get("authorization") !== `Bearer ${ACCESS_TOKEN}`) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    const reason = kind === "errored" ? ErroredSchema.parse(await request.json()).reason : undefined;
    this.reports.push({ sessionId, kind, reason });
    return Response.json({ success: true });
  }
}

// --- MediaMTX, a publisher and the worker's moving parts ----------------------------------------------------

const api = new FakeApi();
/** The speech-to-text provider of live captions: OpenAI-compatible, answering at once. */
const stt = new FakeAiProviders();
let mediamtx: StartedTestContainer | undefined;
let outputRoot = "";
let files: LiveFiles;
let announcements: EndAnnouncements | undefined;
let fileServer: Server | undefined;
let baseUrl = "";

const publishers = new Set<ChildProcess>();
const spawned: ChildProcess[] = [];

beforeAll(async () => {
  [mediamtx] = await Promise.all([
    new GenericContainer(MEDIAMTX_IMAGE)
      .withCopyContentToContainer([{ content: MEDIAMTX_CONFIG, target: "/mediamtx.yml" }])
      .withExposedPorts(RTSP_PORT, HLS_PORT)
      .withWaitStrategy(Wait.forLogMessage(/\[RTSP\] started with listeners/))
      .start(),
    api.start(),
    stt.start(),
  ]);
  outputRoot = await mkdtemp(path.join(tmpdir(), "vidcastx-live-test-"));
  files = new LiveFiles();
  announcements = new EndAnnouncements(redis.duplicate());
  fileServer = await startHealthServer({ isRunning: () => true }, 0, files.serve);
  baseUrl = `http://127.0.0.1:${String((fileServer.address() as AddressInfo).port)}`;
});

afterEach(() => {
  for (const publisher of publishers) publisher.kill("SIGKILL");
  publishers.clear();
});

afterAll(async () => {
  // Guarded: when MediaMTX fails to start, beforeAll stops before setting these, and its error is the one to read.
  const server = fileServer;
  if (server) {
    await new Promise<void>((resolve) =>
      server.close(() => {
        resolve();
      }),
    );
  }
  await announcements?.close();
  await Promise.all([mediamtx?.stop(), api.stop(), stt.stop()]);
  await rm(outputRoot, { recursive: true, force: true });
  redis.disconnect();
});

/** A value beforeAll sets; the tests only run once it has. */
function started<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} is not started`);
  return value;
}

function rtspAddress(user: string, secret: string, streamId: string): string {
  const server = started(mediamtx, "MediaMTX");
  return `rtsp://${user}:${secret}@${server.getHost()}:${String(server.getMappedPort(RTSP_PORT))}/live/${streamId}`;
}

/** Publish a generated 720p stream with a tone to live/<stream id>, the way an encoder would. */
function publish(streamId: string): ChildProcess {
  const publisher = spawn(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-re",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=1280x720:rate=15",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:sample_rate=48000",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-tune",
      "zerolatency",
      "-g",
      "30",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "64k",
      "-f",
      "rtsp",
      "-rtsp_transport",
      "tcp",
      rtspAddress("publisher", PUBLISH_SECRET, streamId),
    ],
    { stdio: "ignore" },
  );
  publishers.add(publisher);
  return publisher;
}

/** Wait until MediaMTX serves the stream to the live worker's user. */
async function waitUntilReadable(streamId: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      await run("ffprobe", [
        "-v",
        "error",
        "-rtsp_transport",
        "tcp",
        "-show_streams",
        rtspAddress("live-worker", READ_SECRET, streamId),
      ]);
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

function deps(overrides: Partial<LiveWorkerDeps> = {}): LiveWorkerDeps {
  return {
    api: createLiveApi(new MachineClient({ apiUrl: api.url, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET })),
    redis,
    announcements: started(announcements, "the end announcements"),
    files,
    outputRoot,
    baseUrl,
    inputUrl: ({ streamId }) =>
      liveInputUrl({
        host: started(mediamtx, "MediaMTX").getHost(),
        port: started(mediamtx, "MediaMTX").getMappedPort(RTSP_PORT),
        readSecret: READ_SECRET,
        streamId,
      }),
    readSecret: READ_SECRET,
    encoder: "libx264",
    spawn: (args) => {
      const child = spawnFfmpeg(args);
      spawned.push(child);
      return child;
    },
    restartPolicy: { maxFailures: 3, baseDelayMs: 200, maxDelayMs: 1000, stableAfterMs: 60_000 },
    lingerMs: 0,
    ownerRefreshMs: 1000,
    readinessPollMs: 200,
    endGraceMs: 500,
    pruneIntervalMs: 500,
    ...overrides,
  };
}

/** The worker's low-latency wiring, as `index.ts` sets it up, against the test MediaMTX. */
function lowLatencyDeps(): LiveWorkerDeps["lowLatency"] {
  const server = started(mediamtx, "MediaMTX");
  return {
    publishUrl: ({ streamId }, rendition) =>
      liveRenditionUrl({
        host: server.getHost(),
        port: server.getMappedPort(RTSP_PORT),
        readSecret: READ_SECRET,
        streamId,
        rendition,
      }),
    hls: () => testHls(),
  };
}

/** The test MediaMTX's HLS server, read as its CDN. */
function testHls(): { url: string; secret: string } {
  const server = started(mediamtx, "MediaMTX");
  return { url: `http://${server.getHost()}:${String(server.getMappedPort(HLS_PORT))}`, secret: READ_SECRET };
}

/** MediaMTX's LL-HLS media playlist of a path's first variant, read as its CDN; undefined until it has one. */
async function lowLatencyPlaylist(mtxPath: string): Promise<string | undefined> {
  const hls = testHls();
  const headers = { authorization: `Bearer ${hls.secret}` };
  const master = await fetch(`${hls.url}/${mtxPath}/index.m3u8`, { headers });
  if (!master.ok) return undefined;
  const variant = (await master.text()).split("\n").find((line) => line.endsWith(".m3u8"));
  if (variant === undefined) return undefined;
  const media = await fetch(`${hls.url}/${mtxPath}/${variant}`, { headers });
  return media.ok ? media.text() : undefined;
}

function newSession(mode: LiveJobData["mode"], dvrWindowSeconds?: number): LiveJobData {
  const id = randomUUID().replaceAll("-", "").slice(0, 12);
  return { streamId: `ls_${id}`, sessionId: `lss_${id}`, connection: 1, orgId: "org_test", mode, dvrWindowSeconds };
}

async function until<T>(read: () => Promise<T | undefined> | T | undefined, what: string, ms = 90_000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** Ingest's part when the encoder goes away: stop publishing, set the key, announce the end. */
async function endSession(publisher: ChildProcess, sessionId: string): Promise<void> {
  publisher.kill("SIGINT");
  await redis.set(liveEndedKey(sessionId), "1", "EX", 3600);
  await redis.publish(LIVE_ENDED_CHANNEL, sessionId);
}

const ProbeSchema = z.object({
  streams: z.array(
    z.object({ codec_type: z.string(), codec_name: z.string().optional(), height: z.number().optional() }),
  ),
});

/** An independent look at the worker's output: what `ffprobe` finds behind the master playlist it serves. */
async function probeServed(streamId: string) {
  const { stdout } = await run("ffprobe", [
    "-v",
    "error",
    "-show_streams",
    "-of",
    "json",
    `${baseUrl}/live/${streamId}/index.m3u8`,
  ]);
  return ProbeSchema.parse(JSON.parse(stdout)).streams;
}

async function servedText(streamId: string, file: string): Promise<string | undefined> {
  const response = await fetch(`${baseUrl}/live/${streamId}/${file}`);
  return response.ok ? response.text() : undefined;
}

function mediaSequence(playlist: string): number {
  return Number(/#EXT-X-MEDIA-SEQUENCE:(\d+)/.exec(playlist)?.[1] ?? "0");
}

function segmentsOf(playlist: string): string[] {
  return playlist.split("\n").filter((line) => line.endsWith(".ts"));
}

// --- the tests -----------------------------------------------------------------------------------------------

describe("a standard live session", () => {
  it("turns the stream into the H.264 ladder, goes active, serves it and ends cleanly", async () => {
    const data = newSession("standard");
    const publisher = publish(data.streamId);
    await waitUntilReadable(data.streamId);

    // Through BullMQ, the way the worker runs it.
    const connection = fileRedisConnection();
    const queueName = `live-test-${randomUUID()}`;
    const queue = new Queue<LiveJobData>(queueName, { connection });
    const events = new QueueEvents(queueName, { connection });
    const worker = new Worker<LiveJobData>(queueName, createLiveProcessor(deps()), { connection });
    try {
      await Promise.all([worker.waitUntilReady(), events.waitUntilReady()]);
      const job = await queue.add("live", data, { jobId: liveJobId(data.sessionId, data.connection) });

      await until(() => api.reportsFor(data.sessionId).find((r) => r.kind === "active"), "the active report");

      // Registered as the owner, with a TTL the heartbeat keeps up.
      expect(await redis.get(liveOwnerKey(data.streamId))).toBe(baseUrl);
      expect(await redis.ttl(liveOwnerKey(data.streamId))).toBeGreaterThan(0);

      // The master lists the ladder capped at the 720p input; the renditions are live windows of 2 s segments.
      const master = await until(() => servedText(data.streamId, "index.m3u8"), "the master playlist");
      expect(master).toContain("720p.m3u8");
      expect(master).toContain("480p.m3u8");
      expect(master).not.toContain("1080p");
      const rendition = await until(() => servedText(data.streamId, "720p.m3u8"), "the 720p playlist");
      expect(rendition).toMatch(/#EXT-X-TARGETDURATION:[23]\n/);
      expect(rendition).not.toContain("#EXT-X-ENDLIST");
      expect(segmentsOf(rendition)[0]).toMatch(new RegExp(`^${data.sessionId}_720p_\\d{5}\\.ts$`));

      const streams = await probeServed(data.streamId);
      const videoHeights = streams.filter((s) => s.codec_type === "video").map((s) => s.height);
      expect(new Set(videoHeights)).toEqual(new Set([720, 480]));
      expect(streams.filter((s) => s.codec_type === "video").every((s) => s.codec_name === "h264")).toBe(true);
      expect(streams.some((s) => s.codec_type === "audio" && s.codec_name === "aac")).toBe(true);

      await endSession(publisher, data.sessionId);

      expect(await job.waitUntilFinished(events)).toEqual({ outcome: "ended", restarts: 0 });
      expect(api.reportsFor(data.sessionId).map((r) => r.kind)).toEqual(["active"]);
      // After the linger (0 here) the registration and the files are gone.
      await until(
        async () => ((await redis.exists(liveOwnerKey(data.streamId))) === 0 ? true : undefined),
        "the owner registration to go",
      );
      await until(
        async () => ((await fetch(`${baseUrl}/live/${data.streamId}/index.m3u8`)).status === 404 ? true : undefined),
        "the files to go",
      );
    } finally {
      await worker.close(true);
      await events.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });
});

describe("a passthrough live session", () => {
  it("copies the encoder's stream as it is and survives an FFmpeg crash", async () => {
    const data = newSession("passthrough");
    const publisher = publish(data.streamId);
    await waitUntilReadable(data.streamId);
    const firstSpawn = spawned.length;

    const result = runLiveSession(data, deps());

    await until(() => api.reportsFor(data.sessionId).find((r) => r.kind === "active"), "the active report");
    expect(await servedText(data.streamId, "index.m3u8")).toBe(
      "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-STREAM-INF:BANDWIDTH=6000000\nsource.m3u8\n",
    );
    const streams = await probeServed(data.streamId);
    expect(streams.find((s) => s.codec_type === "video")).toMatchObject({ codec_name: "h264", height: 720 });
    expect(streams.find((s) => s.codec_type === "audio")).toMatchObject({ codec_name: "aac" });

    // Crash FFmpeg mid-session.
    const before = await until(() => servedText(data.streamId, "source.m3u8"), "the source playlist");
    const crashed = spawned[firstSpawn];
    if (!crashed) throw new Error("the worker did not start FFmpeg");
    crashed.kill("SIGKILL");

    // It comes back, and the playlist carries on from where it was instead of starting over.
    await until(() => (spawned.length > firstSpawn + 1 ? true : undefined), "FFmpeg to be restarted");
    const after = await until(async () => {
      const playlist = await servedText(data.streamId, "source.m3u8");
      const fresh = playlist && segmentsOf(playlist).some((segment) => !before.includes(segment));
      return fresh ? playlist : undefined;
    }, "segments from the restarted FFmpeg");
    expect(mediaSequence(after)).toBeGreaterThanOrEqual(mediaSequence(before));

    await endSession(publisher, data.sessionId);

    expect(await result).toEqual({ outcome: "ended", restarts: 1 });
    expect(api.reportsFor(data.sessionId).map((r) => r.kind)).toEqual(["active"]);
  });
});

describe("a standard live session at low latency (Q6 option A)", () => {
  it("publishes every rendition back into MediaMTX and goes active once MediaMTX packages them", async () => {
    const data = { ...newSession("standard"), latency: "low" as const };
    const publisher = publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const result = runLiveSession(data, deps({ lowLatency: lowLatencyDeps() }));

    await until(() => api.reportsFor(data.sessionId).find((r) => r.kind === "active"), "the active report");
    // The master on disk only names the renditions, for the API to compose the LL master from.
    const master = await servedText(data.streamId, "index.m3u8");
    expect(master?.split("\n").filter((line) => line.endsWith(".m3u8"))).toEqual(["720p.m3u8", "480p.m3u8"]);
    for (const rendition of ["720p", "480p"]) {
      const playlist = await until(
        () => lowLatencyPlaylist(`live/${data.streamId}/${rendition}`),
        `MediaMTX's ${rendition} playlist`,
      );
      expect(playlist).toContain("#EXT-X-PART:");
      expect(playlist).toContain("CAN-BLOCK-RELOAD=YES");
    }

    await endSession(publisher, data.sessionId);

    expect(await result).toEqual({ outcome: "ended", restarts: 0 });
  });
});

describe("a standard live session at low latency with a DVR window", () => {
  it("keeps the window MediaMTX no longer holds on disk, indexed in MediaMTX's numbering", async () => {
    // 24 s of DVR against MediaMTX's 7 segments (2 s each: the ladder's keyframe interval).
    const data = { ...newSession("standard", 24), latency: "low" as const };
    const publisher = publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const result = runLiveSession(data, deps({ lowLatency: lowLatencyDeps() }));

    // Until the copy reaches further back than MediaMTX's own window.
    const index = await until(async () => {
      const [text, edge] = await Promise.all([
        servedText(data.streamId, "ll-720p-video1_stream.m3u8"),
        lowLatencyPlaylist(`live/${data.streamId}/720p`),
      ]);
      return text && edge && mediaSequence(text) < mediaSequence(edge) ? text : undefined;
    }, "the DVR window to reach past MediaMTX's");

    const oldestSegment = index.split("\n").find((line) => line.endsWith(".mp4") && !line.startsWith("#"));
    const seconds = index
      .split("\n")
      .filter((line) => line.startsWith("#EXTINF:"))
      .reduce((total, line) => total + Number.parseFloat(line.slice("#EXTINF:".length)), 0);
    expect(seconds).toBeLessThanOrEqual(24);
    expect(index).toContain("#EXT-X-MAP:URI=");
    expect(index).toContain("#EXT-X-PROGRAM-DATE-TIME:");
    // The oldest segment of the window is on the worker, under its playback name.
    const oldest = await fetch(`${baseUrl}/live/${data.streamId}/720p-${oldestSegment ?? ""}`);
    expect(oldest.status).toBe(200);
    expect(oldest.headers.get("content-type")).toBe("video/mp4");
    await oldest.body?.cancel();

    await endSession(publisher, data.sessionId);
    expect(await result).toEqual({ outcome: "ended", restarts: 0 });
  });
});

describe("a passthrough live session at low latency (Q6 option B)", () => {
  it("keeps its own copy and goes active once MediaMTX packages the encoder's stream", async () => {
    const data = { ...newSession("passthrough"), latency: "low" as const };
    const publisher = publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const result = runLiveSession(data, deps({ lowLatency: lowLatencyDeps() }));

    await until(() => api.reportsFor(data.sessionId).find((r) => r.kind === "active"), "the active report");
    expect(await servedText(data.streamId, "source.m3u8")).toContain("#EXTINF:");
    const playlist = await until(() => lowLatencyPlaylist(`live/${data.streamId}`), "MediaMTX's playlist");
    expect(playlist).toContain("#EXT-X-PART:");

    await endSession(publisher, data.sessionId);

    expect(await result).toEqual({ outcome: "ended", restarts: 0 });
  });
});

/** The segment numbers of one rendition that are on disk now, oldest first. */
async function segmentNumbersOnDisk(data: LiveJobData, rendition: string): Promise<number[]> {
  const names = await readdir(path.join(outputRoot, data.streamId, liveJobId(data.sessionId, data.connection)));
  const pattern = new RegExp(`^${data.sessionId}_${rendition}_(\\d+)\\.ts$`);
  return names
    .flatMap((name) => {
      const number = pattern.exec(name)?.[1];
      return number === undefined ? [] : [Number(number)];
    })
    .toSorted((a, b) => a - b);
}

function segmentNumber(segment: string): number {
  return Number(/_(\d+)\.ts$/.exec(segment)?.[1] ?? Number.NaN);
}

describe("a DVR window", () => {
  it("lists the whole window in the playlist and keeps only that (and a small margin) on disk", async () => {
    // 20 s of DVR: 10 segments of 2 s, against the plain window's 6.
    const data = newSession("passthrough", 20);
    const publisher = publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const result = runLiveSession(data, deps());

    // Until the window is full and has slid well past its start.
    const playlist = await until(async () => {
      const text = await servedText(data.streamId, "source.m3u8");
      return text && mediaSequence(text) >= 8 ? text : undefined;
    }, "the DVR window to fill and slide");

    const listed = segmentsOf(playlist);
    expect(listed).toHaveLength(10);
    expect(playlist).not.toContain("#EXT-X-ENDLIST");
    expect(playlist).not.toContain("#EXT-X-PLAYLIST-TYPE");
    // Every listed segment is there to seek back to, the oldest included.
    const oldest = segmentNumber(listed[0] ?? "");
    for (const segment of [listed[0], listed.at(-1)]) {
      expect((await fetch(`${baseUrl}/live/${data.streamId}/${segment ?? ""}`)).status).toBe(200);
    }

    // On disk: the window, FFmpeg's few segments behind it and the one being written; nothing older.
    const onDisk = await segmentNumbersOnDisk(data, "source");
    expect(onDisk.length).toBeLessThanOrEqual(10 + PRUNE_MARGIN_SEGMENTS + 1);
    expect(onDisk[0]).toBeGreaterThanOrEqual(oldest - PRUNE_MARGIN_SEGMENTS);
    expect(onDisk).toEqual(expect.arrayContaining(listed.map((segment) => segmentNumber(segment))));

    await endSession(publisher, data.sessionId);
    expect(await result).toEqual({ outcome: "ended", restarts: 0 });
  });

  it("keeps the plain 12 s window when the stream has no DVR", async () => {
    const data = newSession("passthrough", 0);
    const publisher = publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const result = runLiveSession(data, deps());

    const playlist = await until(async () => {
      const text = await servedText(data.streamId, "source.m3u8");
      return text && mediaSequence(text) >= 2 ? text : undefined;
    }, "the window to slide");
    expect(segmentsOf(playlist)).toHaveLength(6);
    expect((await segmentNumbersOnDisk(data, "source")).length).toBeLessThanOrEqual(6 + PRUNE_MARGIN_SEGMENTS + 1);

    await endSession(publisher, data.sessionId);
    expect(await result).toEqual({ outcome: "ended", restarts: 0 });
  });
});

describe("a session FFmpeg cannot keep up", () => {
  it("is reported as errored after the restarts run out", async () => {
    const data = newSession("passthrough");

    // Nobody publishes: MediaMTX has no such stream, so every FFmpeg run fails at once.
    const result = await runLiveSession(data, deps());

    expect(result).toMatchObject({ outcome: "errored", restarts: 2 });
    const reports = api.reportsFor(data.sessionId);
    expect(reports.map((r) => r.kind)).toEqual(["errored"]);
    expect(reports[0]?.reason).toContain("3 failures in a row");
    expect(reports[0]?.reason).not.toContain(READ_SECRET);
  });

  it("is just over, not errored, when ingest already ended it before the worker could read it", async () => {
    const data = newSession("standard");
    await redis.set(liveEndedKey(data.sessionId), "1", "EX", 3600);

    const result = await runLiveSession(data, deps());

    expect(result).toEqual({ outcome: "ended", restarts: 0 });
    expect(api.reportsFor(data.sessionId)).toEqual([]);
  });
});

describe("the output folder", () => {
  it("is removed once the session is over", async () => {
    const data = newSession("passthrough");
    await redis.set(liveEndedKey(data.sessionId), "1", "EX", 3600);

    await runLiveSession(data, deps());

    await until(
      async () => ((await readdir(path.join(outputRoot, data.streamId))).length === 0 ? true : undefined),
      "the session folder to go",
    );
    await expect(
      readFile(path.join(outputRoot, data.streamId, liveJobId(data.sessionId, data.connection), "index.m3u8")),
    ).rejects.toThrow();
  });

  it("of an earlier connection is cleaned up without touching the reconnect's", async () => {
    const data = newSession("passthrough");
    await redis.set(liveEndedKey(data.sessionId), "1", "EX", 3600);

    await runLiveSession(data, deps({ lingerMs: 1000 }));
    // Within the linger the encoder is back: the session's second connection serves the stream from its own folder.
    const next = liveJobId(data.sessionId, 2);
    const nextFolder = path.join(outputRoot, data.streamId, next);
    await mkdir(nextFolder, { recursive: true });
    await writeFile(path.join(nextFolder, "index.m3u8"), "#EXTM3U\n");
    files.publish(data.streamId, next, nextFolder);
    await redis.set(liveOwnerKey(data.streamId), baseUrl, "EX", 60);

    await until(
      async () => ((await readdir(path.join(outputRoot, data.streamId))).length === 1 ? true : undefined),
      "the first connection's folder to go",
    );
    expect(await readdir(path.join(outputRoot, data.streamId))).toEqual([next]);
    expect(files.sessionOf(data.streamId)).toBe(next);
    expect(await redis.get(liveOwnerKey(data.streamId))).toBe(baseUrl);
    files.withdraw(data.streamId, next);
  });
});

describe("live captions", () => {
  it("transcribes the stream through the provider into a live WebVTT subtitles playlist", async () => {
    const data: LiveJobData = { ...newSession("standard", 60), captions: { language: "en" } };
    stt.reset();
    stt.segments = [{ start: 0.4, end: 2.6, text: "Welcome to the live stream" }];
    const reports: ChunkReport[] = [];
    const publisher = publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const result = runLiveSession(
      data,
      deps({
        transcribe: createTranscriber({ baseUrl: `${stt.baseUrl}/v1`, apiKey: "sk-stt", model: "whisper-1" }),
        captionsPollMs: 200,
        onCaptionChunk: (report) => reports.push(report),
      }),
    );

    // The worker serves the subtitles playlist with WebVTT segments of the session.
    const playlist = await until(async () => {
      const text = await servedText(data.streamId, CAPTIONS_PLAYLIST);
      return text && text.split("\n").filter((line) => line.endsWith(".vtt")).length >= 2 ? text : undefined;
    }, "two caption segments");
    expect(playlist).toContain("#EXT-X-PROGRAM-DATE-TIME:");
    expect(playlist).toMatch(/#EXTINF:\d+\.\d{3},/);
    const vttName = playlist.split("\n").find((line) => line.endsWith(".vtt"));
    expect(vttName).toMatch(new RegExp(`^${data.sessionId}_captions_\\d{5}\\.vtt$`));
    const response = await fetch(`${baseUrl}/live/${data.streamId}/${vttName ?? ""}`);
    expect(response.headers.get("content-type")).toBe("text/vtt; charset=utf-8");
    const vtt = await response.text();
    expect(vtt).toMatch(/^WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:\d+,LOCAL:00:00:00\.000\n/);
    expect(vtt).toContain("00:00:00.400 --> 00:00:02.600\nWelcome to the live stream");

    // Each chunk went to the provider as WAV, in the stream's language; later ones carry the text before them.
    const requests = stt.requestsTo("/v1/audio/transcriptions");
    expect(requests[0]?.body).toMatchObject({ model: "whisper-1", language: "en", response_format: "verbose_json" });
    expect(requests[0]?.body.file).toMatchObject({ name: "chunk.wav" });
    expect(requests[1]?.body.prompt).toBe("Welcome to the live stream");

    // The pipeline's own delay: from the end of a chunk's audio to its captions being published,
    // with a provider that answers at once. Logged for the record; the bound only catches a stall.
    const measured = reports.filter((report) => report.error === null && report.audioEndAt !== null);
    expect(measured.length).toBeGreaterThanOrEqual(2);
    for (const report of measured) {
      console.log(
        "[live captions delay] segments %s–%s: %s ms after the audio (cut %s ms, speech-to-text %s ms)",
        String(report.firstSequence),
        String(report.lastSequence),
        String(report.publishedAt - (report.audioEndAt ?? 0)),
        String(report.extractMs),
        String(report.transcribeMs),
      );
      expect(report.publishedAt - (report.audioEndAt ?? 0)).toBeLessThan(5000);
    }

    await endSession(publisher, data.sessionId);
    expect(await result).toEqual({ outcome: "ended", restarts: 0 });
  });

  it("runs the session without captions when the worker has no speech-to-text", async () => {
    const data: LiveJobData = { ...newSession("passthrough"), captions: { language: "en" } };
    const publisher = publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const result = runLiveSession(data, deps());
    await until(() => api.reportsFor(data.sessionId).find((r) => r.kind === "active"), "the active report");
    expect((await fetch(`${baseUrl}/live/${data.streamId}/${CAPTIONS_PLAYLIST}`)).status).toBe(404);

    await endSession(publisher, data.sessionId);
    expect(await result).toEqual({ outcome: "ended", restarts: 0 });
  });
});

describe("the input's health", () => {
  it("measures the encoder's resolution, frame rate, bitrate and keyframe interval, and serves it", async () => {
    const data = newSession("passthrough");
    publish(data.streamId);
    await waitUntilReadable(data.streamId);
    const inputUrl = deps().inputUrl(data);

    // The publisher sends 1280x720 at 15 fps with a keyframe every 30 frames (2 s).
    const health = await sampleHealth(inputUrl);
    expect(health).toMatchObject({ width: 1280, height: 720, sampleSeconds: 6 });
    expect(health.frameRate).toBeGreaterThan(13);
    expect(health.frameRate).toBeLessThan(17);
    expect(health.keyframeIntervalSeconds).toBeGreaterThan(1.8);
    expect(health.keyframeIntervalSeconds).toBeLessThan(2.2);
    expect(health.videoBitrateKbps).toBeGreaterThan(0);

    // Over the worker's internal HTTP server, for a stream it runs.
    const monitor = new StreamHealthMonitor({ files, inputUrl: () => inputUrl, redact: (text) => text });
    const server = await startHealthServer({ isRunning: () => true }, 0, monitor.serve);
    const statsBase = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    try {
      expect((await fetch(`${statsBase}/stats/${data.streamId}`)).status).toBe(404);
      files.publish(data.streamId, data.sessionId, outputRoot);
      const served = await until(async () => {
        const response = await fetch(`${statsBase}/stats/${data.streamId}`);
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("no-store");
        const body = z.object({ health: z.object({ width: z.number() }).nullable() }).parse(await response.json());
        return body.health ?? undefined;
      }, "a served sample");
      expect(served.width).toBe(1280);
    } finally {
      files.withdraw(data.streamId, data.sessionId);
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
    }
  });
});
