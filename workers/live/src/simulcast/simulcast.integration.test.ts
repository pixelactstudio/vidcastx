import { execFile, spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { FetchServer } from "@vidcastx/testing/http-server";
import type { StartedTestContainer } from "testcontainers";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { MachineClient } from "@vidcastx/m2m";
import { LIVE_ENDED_CHANNEL, liveEndedKey } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";
import { startFetchServer } from "@vidcastx/testing/http-server";

import type { SimulcastTargetStatus } from "../api";
import type { LiveWorkerDeps } from "../live-session";
import { createLiveApi } from "../api";
import { liveInputUrl, redactSecret } from "../ffmpeg/live-args";
import { LiveFiles } from "../live-files";
import { runLiveSession } from "../live-session";
import { startMediaMtx } from "../mediamtx-test-container";
import { EndAnnouncements } from "../session-end";
import { SessionSimulcast } from "./simulcast";

const run = promisify(execFile);

// Real FFmpeg publishing, forwarding and probing across two MediaMTX servers on a shared CI runner.
vi.setConfig({ testTimeout: 180_000 });

const RTSP_PORT = 8554;
const RTMP_PORT = 1935;
const API_PORT = 9997;
const READ_SECRET = "test-read-secret";
const PUBLISH_SECRET = "test-publish-secret";
const ACCESS_TOKEN = "test-access-token";

/** Our ingest: RTSP only, a publisher (standing in for OBS) and the live worker, which may only read. */
const SOURCE_CONFIG = `
api: false
rtsp: true
rtspTransports: [tcp]
rtspAuthMethods: [basic]
rtmp: false
hls: false
webrtc: false
srt: false
moq: false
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
paths:
  all_others:
`;

/**
 * The other platform (standing in for YouTube or Twitch): RTMP in, the key
 * as the last path segment, RTSP out so the test can look at what arrived,
 * and the control API to see and kick connections.
 */
const TARGET_CONFIG = `
rtmp: true
rtsp: true
rtspTransports: [tcp]
rtspAuthMethods: [basic]
hls: false
webrtc: false
srt: false
moq: false
api: true
authInternalUsers:
  - user: any
    pass:
    ips: []
    permissions:
      - action: publish
      - action: read
      - action: api
paths:
  all_others:
`;

// --- the fake API: the session's targets and the status reports ---------------------------------------------

interface TargetReport {
  sessionId: string;
  targetId: string;
  status: SimulcastTargetStatus;
  error?: string;
}

const ReportSchema = z.object({
  status: z.enum(["idle", "starting", "live", "retrying", "failed"]),
  error: z.string().optional(),
});

interface FakeTarget {
  id: string;
  publishUrl: string;
  streamKey: string;
  reconnects?: number;
}

class FakeApi {
  readonly reports: TargetReport[] = [];
  /** The targets each session forwards to; a session that is not listed has none. */
  readonly targets = new Map<string, FakeTarget[]>();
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

  statusesOf(targetId: string): SimulcastTargetStatus[] {
    return this.reports.filter((report) => report.targetId === targetId).map((report) => report.status);
  }

  private async handle(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/internal/token") return Response.json({ access_token: ACCESS_TOKEN, expires_in: 3600 });
    if (request.headers.get("authorization") !== `Bearer ${ACCESS_TOKEN}`) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    const list = /^\/api\/internal\/live\/sessions\/([^/]+)\/simulcast-targets$/.exec(pathname);
    if (list?.[1] !== undefined && request.method === "GET") {
      return Response.json({ ended: false, targets: this.targets.get(list[1]) ?? [] });
    }
    const status = /^\/api\/internal\/live\/sessions\/([^/]+)\/simulcast-targets\/([^/]+)\/status$/.exec(pathname);
    if (status?.[1] !== undefined && status[2] !== undefined && request.method === "POST") {
      const body = ReportSchema.parse(await request.json());
      this.reports.push({ sessionId: status[1], targetId: status[2], ...body });
      return Response.json({ success: true });
    }
    if (/\/(active|errored)$/.test(pathname)) return Response.json({ success: true });
    return new Response("not found", { status: 404 });
  }
}

// --- two MediaMTX servers and a publisher ---------------------------------------------------------------------

const api = new FakeApi();
let source: StartedTestContainer | undefined;
let target: StartedTestContainer | undefined;
let outputRoot = "";
let announcements: EndAnnouncements | undefined;
const publishers = new Set<ChildProcess>();

beforeAll(async () => {
  [source, target] = await Promise.all([
    startMediaMtx(SOURCE_CONFIG, [RTSP_PORT], ["RTSP"]),
    startMediaMtx(TARGET_CONFIG, [RTSP_PORT, RTMP_PORT, API_PORT], ["RTSP", "RTMP"]),
    api.start(),
  ]);
  outputRoot = await mkdtemp(path.join(tmpdir(), "vidcastx-simulcast-test-"));
  announcements = new EndAnnouncements(redis.duplicate());
});

afterEach(() => {
  for (const publisher of publishers) publisher.kill("SIGKILL");
  publishers.clear();
});

afterAll(async () => {
  // Guarded: when MediaMTX fails to start, beforeAll stops before setting these, and its error is the one to read.
  await announcements?.close();
  await Promise.all([source?.stop(), target?.stop(), api.stop()]);
  await rm(outputRoot, { recursive: true, force: true });
  redis.disconnect();
});

/** A value beforeAll sets; the tests only run once it has. */
function started<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} is not started`);
  return value;
}

function sourceUrl(user: string, secret: string, streamId: string): string {
  return `rtsp://${user}:${secret}@${started(source, "the source MediaMTX").getHost()}:${String(started(source, "the source MediaMTX").getMappedPort(RTSP_PORT))}/live/${streamId}`;
}

function inputUrl(streamId: string): string {
  return liveInputUrl({
    host: started(source, "the source MediaMTX").getHost(),
    port: started(source, "the source MediaMTX").getMappedPort(RTSP_PORT),
    readSecret: READ_SECRET,
    streamId,
  });
}

/** A target on the second MediaMTX: the platform's server, with a fresh key. */
function newTarget(): FakeTarget {
  const streamKey = `sk-${randomUUID()}`;
  const server = `rtmp://${started(target, "the target MediaMTX").getHost()}:${String(started(target, "the target MediaMTX").getMappedPort(RTMP_PORT))}/live`;
  return { id: `sct_${randomUUID().slice(0, 8)}`, publishUrl: `${server}/${streamKey}`, streamKey };
}

/** The codecs of a browser publishing over WebRTC (WHIP): VP8 video and Opus audio. */
const BROWSER_CODECS = ["-c:v", "libvpx", "-deadline", "realtime", "-b:v", "1M", "-c:a", "libopus", "-b:a", "64k"];

/** An encoder's codecs: H.264 and AAC. */
const ENCODER_CODECS = [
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
];

/** Publish a generated 720p stream with a tone to our ingest, the way an encoder (or a browser) would. */
function publish(streamId: string, codecs: readonly string[] = ENCODER_CODECS): ChildProcess {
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
      ...codecs,
      "-f",
      "rtsp",
      "-rtsp_transport",
      "tcp",
      sourceUrl("publisher", PUBLISH_SECRET, streamId),
    ],
    { stdio: "ignore" },
  );
  publishers.add(publisher);
  return publisher;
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

/** Wait until our ingest serves the stream to the live worker's user. */
async function waitUntilReadable(streamId: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      await run("ffprobe", ["-v", "error", "-rtsp_transport", "tcp", "-show_streams", inputUrl(streamId)]);
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

const targetApi = () =>
  `http://${started(target, "the target MediaMTX").getHost()}:${String(started(target, "the target MediaMTX").getMappedPort(API_PORT))}`;

const PathSchema = z.object({ ready: z.boolean() });
const ConnsSchema = z.object({ items: z.array(z.object({ id: z.string(), path: z.string() })) });

/** Whether the target platform has the stream published under the key. */
async function arrived(key: string): Promise<boolean> {
  const response = await fetch(`${targetApi()}/v3/paths/get/live/${key}`);
  return response.ok && PathSchema.parse(await response.json()).ready;
}

const ProbeSchema = z.object({
  streams: z.array(
    z.object({ codec_type: z.string(), codec_name: z.string().optional(), height: z.number().optional() }),
  ),
});

/** An independent look at what arrived at the target. */
async function probeTarget(key: string) {
  const url = `rtsp://${started(target, "the target MediaMTX").getHost()}:${String(started(target, "the target MediaMTX").getMappedPort(RTSP_PORT))}/live/${key}`;
  const { stdout } = await run("ffprobe", [
    "-v",
    "error",
    "-rtsp_transport",
    "tcp",
    "-show_streams",
    "-of",
    "json",
    url,
  ]);
  return ProbeSchema.parse(JSON.parse(stdout)).streams;
}

/** Cut the forwarder's connection at the target, as a platform hiccup would. */
async function kickAt(key: string): Promise<void> {
  const conns = ConnsSchema.parse(await (await fetch(`${targetApi()}/v3/rtmpconns/list`)).json());
  const conn = conns.items.find((item) => item.path === `live/${key}`);
  if (!conn) throw new Error(`no RTMP connection publishes live/${key}`);
  const response = await fetch(`${targetApi()}/v3/rtmpconns/kick/${conn.id}`, { method: "POST" });
  expect(response.ok).toBe(true);
}

function liveApi() {
  return createLiveApi(new MachineClient({ apiUrl: api.url, clientId: "worker-live", clientSecret: "secret" }));
}

function newSession() {
  const id = randomUUID().replaceAll("-", "").slice(0, 12);
  return {
    streamId: `ls_${id}`,
    sessionId: `lss_${id}`,
    connection: 1,
    orgId: "org_test",
    mode: "passthrough" as const,
  };
}

const redactRead = (text: string) => redactSecret(text, READ_SECRET);

// --- the tests -----------------------------------------------------------------------------------------------

describe("simulcast during a live session", () => {
  it("forwards the encoder's stream, unchanged, to the target and stops with the session", async () => {
    const data = newSession();
    const destination = newTarget();
    api.targets.set(data.sessionId, [destination]);
    const publisher = publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const deps: LiveWorkerDeps = {
      api: liveApi(),
      redis,
      announcements: started(announcements, "the end announcements"),
      files: new LiveFiles(),
      outputRoot,
      baseUrl: "http://127.0.0.1:1",
      inputUrl: ({ streamId }) => inputUrl(streamId),
      readSecret: READ_SECRET,
      encoder: "libx264",
      lingerMs: 0,
      readinessPollMs: 200,
      endGraceMs: 500,
      simulcast: { refreshMs: 1000 },
    };
    const session = runLiveSession(data, deps);

    await until(() => (api.statusesOf(destination.id).includes("live") ? true : undefined), "the target to go live");
    await until(async () => ((await arrived(destination.streamKey)) ? true : undefined), "the stream at the target");

    // A copy: the encoder's 720p H.264 and AAC, as sent.
    const streams = await probeTarget(destination.streamKey);
    expect(streams.find((s) => s.codec_type === "video")).toMatchObject({ codec_name: "h264", height: 720 });
    expect(streams.find((s) => s.codec_type === "audio")).toMatchObject({ codec_name: "aac" });

    // Ingest ends the session.
    publisher.kill("SIGINT");
    await redis.set(liveEndedKey(data.sessionId), "1", "EX", 3600);
    await redis.publish(LIVE_ENDED_CHANNEL, data.sessionId);
    await session;

    // starting, live, then idle once the session is over. On a busy runner the target may drop the
    // connection meanwhile; the worker then retries and goes live again, but never gives up.
    const statuses = api.statusesOf(destination.id);
    expect(statuses.slice(0, 2)).toEqual(["starting", "live"]);
    expect(statuses.at(-1)).toBe("idle");
    expect(statuses.slice(2, -1)).not.toContain("failed");
    expect(statuses.slice(2, -1)).not.toContain("idle");
    await until(async () => ((await arrived(destination.streamKey)) ? undefined : true), "the target to be left");
  });
});

describe("simulcast of a browser (WHIP) session", () => {
  it("turns VP8 and Opus into the H.264 and AAC an RTMP platform takes", async () => {
    const data = { ...newSession(), mode: "standard" as const, protocol: "webrtc" as const };
    const destination = newTarget();
    api.targets.set(data.sessionId, [destination]);
    const publisher = publish(data.streamId, BROWSER_CODECS);
    await waitUntilReadable(data.streamId);

    const deps: LiveWorkerDeps = {
      api: liveApi(),
      redis,
      announcements: started(announcements, "the end announcements"),
      files: new LiveFiles(),
      outputRoot,
      baseUrl: "http://127.0.0.1:1",
      inputUrl: ({ streamId }) => inputUrl(streamId),
      readSecret: READ_SECRET,
      encoder: "libx264",
      lingerMs: 0,
      readinessPollMs: 200,
      endGraceMs: 500,
      simulcast: { refreshMs: 1000 },
    };
    const session = runLiveSession(data, deps);
    try {
      await until(async () => ((await arrived(destination.streamKey)) ? true : undefined), "the stream at the target");
      const streams = await probeTarget(destination.streamKey);
      expect(streams.find((s) => s.codec_type === "video")).toMatchObject({ codec_name: "h264" });
      expect(streams.find((s) => s.codec_type === "audio")).toMatchObject({ codec_name: "aac" });
    } finally {
      publisher.kill("SIGINT");
      await redis.set(liveEndedKey(data.sessionId), "1", "EX", 3600);
      await redis.publish(LIVE_ENDED_CHANNEL, data.sessionId);
      await session;
    }
  });
});

describe("a simulcast target that drops", () => {
  it("is retried and goes live again", async () => {
    const data = newSession();
    const destination = newTarget();
    api.targets.set(data.sessionId, [destination]);
    publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const simulcast = new SessionSimulcast({
      api: liveApi(),
      sessionId: data.sessionId,
      inputUrl: inputUrl(data.streamId),
      redact: redactRead,
      policy: { maxFailures: 5, baseDelayMs: 500, maxDelayMs: 1000, stableAfterMs: 60_000 },
      refreshMs: 60_000,
      tag: "[test]",
    });
    simulcast.start();
    try {
      await until(async () => ((await arrived(destination.streamKey)) ? true : undefined), "the stream at the target");

      await kickAt(destination.streamKey);

      await until(
        () => (api.statusesOf(destination.id).includes("retrying") ? true : undefined),
        "the retrying report",
      );
      await until(
        () => (api.statusesOf(destination.id).filter((s) => s === "live").length === 2 ? true : undefined),
        "the target to be live again",
      );
      expect(
        await until(async () => ((await arrived(destination.streamKey)) ? true : undefined), "the stream again"),
      ).toBe(true);
      const retrying = api.reports.find((r) => r.targetId === destination.id && r.status === "retrying");
      expect(retrying?.error).toBeTruthy();
      expect(retrying?.error).not.toContain(destination.streamKey);
    } finally {
      await simulcast.stop();
    }
    expect(api.statusesOf(destination.id).at(-1)).toBe("idle");
  });

  it("fails after the retries run out, without leaking its key", async () => {
    const data = newSession();
    // Nothing listens there: every attempt fails at once.
    const unreachable: FakeTarget = {
      id: "sct_unreachable",
      streamKey: `sk-${randomUUID()}`,
      publishUrl: "",
    };
    unreachable.publishUrl = `rtmp://127.0.0.1:9/live/${unreachable.streamKey}`;
    api.targets.set(data.sessionId, [unreachable]);
    publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const simulcast = new SessionSimulcast({
      api: liveApi(),
      sessionId: data.sessionId,
      inputUrl: inputUrl(data.streamId),
      redact: redactRead,
      policy: { maxFailures: 3, baseDelayMs: 200, maxDelayMs: 400, stableAfterMs: 60_000 },
      refreshMs: 60_000,
      tag: "[test]",
    });
    simulcast.start();
    try {
      await until(() => (api.statusesOf(unreachable.id).includes("failed") ? true : undefined), "the failed report");
    } finally {
      await simulcast.stop();
    }

    expect(api.statusesOf(unreachable.id)).toEqual([
      "starting",
      "retrying",
      "starting",
      "retrying",
      "starting",
      "failed",
    ]);
    const errors = api.reports.filter((r) => r.targetId === unreachable.id).map((r) => r.error ?? "");
    expect(errors.at(-1)).toContain("3 failures in a row");
    for (const error of errors) {
      expect(error).not.toContain(unreachable.streamKey);
      expect(error).not.toContain(READ_SECRET);
    }
  });

  it("tries a failed target again when someone asks to reconnect it, with the same URL (KNOWN-05)", async () => {
    const data = newSession();
    const unreachable: FakeTarget = { id: "sct_reconnect", streamKey: `sk-${randomUUID()}`, publishUrl: "" };
    unreachable.publishUrl = `rtmp://127.0.0.1:9/live/${unreachable.streamKey}`;
    api.targets.set(data.sessionId, [unreachable]);
    publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const simulcast = new SessionSimulcast({
      api: liveApi(),
      sessionId: data.sessionId,
      inputUrl: inputUrl(data.streamId),
      redact: redactRead,
      policy: { maxFailures: 1, baseDelayMs: 200, maxDelayMs: 400, stableAfterMs: 60_000 },
      refreshMs: 300,
      tag: "[test]",
    });
    simulcast.start();
    try {
      await until(() => (api.statusesOf(unreachable.id).includes("failed") ? true : undefined), "the failed report");
      const reportsWhenFailed = api.statusesOf(unreachable.id).length;

      api.targets.set(data.sessionId, [{ ...unreachable, reconnects: 1 }]);

      await until(
        () => (api.statusesOf(unreachable.id).slice(reportsWhenFailed).includes("starting") ? true : undefined),
        "a new attempt",
      );
    } finally {
      await simulcast.stop();
    }
  });

  it("follows the API: a target added later starts, a removed one stops", async () => {
    const data = newSession();
    const first = newTarget();
    const second = newTarget();
    api.targets.set(data.sessionId, [first]);
    publish(data.streamId);
    await waitUntilReadable(data.streamId);

    const simulcast = new SessionSimulcast({
      api: liveApi(),
      sessionId: data.sessionId,
      inputUrl: inputUrl(data.streamId),
      redact: redactRead,
      policy: { maxFailures: 5, baseDelayMs: 500, maxDelayMs: 1000, stableAfterMs: 60_000 },
      refreshMs: 500,
      tag: "[test]",
    });
    simulcast.start();
    try {
      await until(async () => ((await arrived(first.streamKey)) ? true : undefined), "the first target");

      api.targets.set(data.sessionId, [second]);

      await until(async () => ((await arrived(second.streamKey)) ? true : undefined), "the second target");
      await until(async () => ((await arrived(first.streamKey)) ? undefined : true), "the first target to be left");
      expect(api.statusesOf(first.id).at(-1)).toBe("idle");
      expect(simulcast.targetIds).toEqual([second.id]);
    } finally {
      await simulcast.stop();
    }
  });
});
