import type { IngestServer } from "@server/live/ingest-servers";
import { setAiConfig } from "@server/ai/config";
import { app } from "@server/app";
import { reconcileLiveStreams } from "@server/live/ingest-sync";
import { moveLiveStream } from "@server/live/lifecycle";
import { setMediaMtxClient } from "@server/live/mediamtx";
import { markIngestServerDown } from "@server/live/placement";
import { signPublishToken } from "@server/live/publish-token";
import { liveSettings } from "@server/live/settings";
import { generateStreamKey } from "@server/live/stream-key";
import { dispatcherCronPlugin, reconcileLiveOnce } from "@server/modules/internal/cron";
import { liveAuthRateLimiter } from "@server/modules/internal/rate-limiter";
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished } from "vitest";

import { and, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { liveQueue, liveRecordingQueueFor } from "@vidcastx/queue";
import { liveJobId, liveRecordingDiskKey } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { api, useTestApp } from "../helpers/app";
import { createOrganization, createSession } from "../helpers/auth";
import { FakeLiveWorker } from "./fake-live-worker";
import { FakeMediaMtx } from "./fake-mediamtx";
import { FAKE_ANSWER, FAKE_SESSION_ID, FakeWhepServer } from "./fake-whep";
import { eventsSentTo, insertLiveStream, subscribeToEverything, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

const liveApi = api.v1["live-streams"];

/** The servers of an install without LIVE_INGEST_SERVERS (the test environment sets none). */
const DEFAULT_SERVERS = [...liveSettings.ingestServers];

function defaultServer(): IngestServer {
  const [only] = DEFAULT_SERVERS;
  if (!only) throw new Error("the default install has no ingest server");
  return only;
}

function server(id: string, overrides: Partial<IngestServer> = {}): IngestServer {
  return {
    id,
    rtmp: `rtmp://${id}.live.example.com:1935`,
    rtmps: null,
    srt: `srt://${id}.live.example.com:8890`,
    apiUrl: `http://mediamtx-${id}:9997`,
    rtsp: { host: `mediamtx-${id}`, port: 8554 },
    hls: { url: `http://mediamtx-${id}:8888`, port: 8888 },
    webrtcUrl: null,
    down: false,
    ...overrides,
  };
}

/** One fake MediaMTX per ingest server. */
let fakes = new Map<string, FakeMediaMtx>();

function fake(serverId: string): FakeMediaMtx {
  const found = fakes.get(serverId);
  if (!found) throw new Error(`no fake MediaMTX for ${serverId}`);
  return found;
}

/** Run the install on these servers, each with its own fake MediaMTX. */
function useServers(...servers: IngestServer[]): void {
  liveSettings.ingestServers = servers;
  fakes = new Map(servers.map((each) => [each.id, new FakeMediaMtx()]));
  setMediaMtxClient((each) => fake(each.id));
}

beforeAll(() => {
  // The schedules start with the import: a real reconciler tick would take the lock, or write during a reset.
  for (const job of Object.values(dispatcherCronPlugin.store.cron)) job.stop();
});

beforeEach(async () => {
  useServers(server("a"), server("b"));
  liveSettings.readSecret = "r".repeat(40);
  await liveAuthRateLimiter.clear();
  await liveQueue.obliterate({ force: true });
  await Promise.all(["a", "b"].map((id) => liveRecordingQueueFor(id).obliterate({ force: true })));
  await redis.del(
    "live-reconciler:lock",
    "live:ingest:down:a",
    "live:ingest:down:b",
    "live:ingest:down:c",
    "live:ingest:down-since:a",
    "live:ingest:down-since:b",
    "live:ingest:down-since:c",
    liveRecordingDiskKey("a"),
    liveRecordingDiskKey("b"),
  );
});

afterAll(async () => {
  await liveQueue.obliterate({ force: true });
  await Promise.all(["a", "b"].map((id) => liveRecordingQueueFor(id).obliterate({ force: true })));
});

async function create(headers: { cookie: string }, name = "Stream") {
  const { data, status, error } = await liveApi.post({ name }, { headers });
  if (status !== 200 || !data) throw new Error(`could not create (${String(status)}: ${JSON.stringify(error)})`);
  return data;
}

async function serverIdOf(liveStreamId: string): Promise<string | null> {
  const [row] = await db
    .select({ serverId: liveStreams.ingestServerId })
    .from(liveStreams)
    .where(eq(liveStreams.id, liveStreamId));
  return row?.serverId ?? null;
}

async function statusOf(liveStreamId: string) {
  const [row] = await db
    .select({ status: liveStreams.status })
    .from(liveStreams)
    .where(eq(liveStreams.id, liveStreamId));
  return row?.status;
}

/** A stream placed on `serverId` whose key the test knows. */
async function placedStream(serverId: string | null, overrides: Partial<typeof liveStreams.$inferInsert> = {}) {
  const id = generateId("ls");
  const { streamKey, hash } = generateStreamKey(id);
  const stream = await insertLiveStream(await createOrganization(), {
    id,
    streamKeyHash: hash,
    ingestServerId: serverId,
    ...overrides,
  });
  return { stream, streamKey };
}

async function openSessionId(liveStreamId: string): Promise<string | undefined> {
  const [session] = await db
    .select({ id: liveSessions.id })
    .from(liveSessions)
    .where(and(eq(liveSessions.liveStreamId, liveStreamId), isNull(liveSessions.endedAt)));
  return session?.id;
}

const authOn = (
  serverId: string | undefined,
  body: { action: string; path: string; password?: string; user?: string; token?: string; protocol?: string },
) =>
  api.internal.live.auth.post(
    { protocol: "rtmp", ip: "203.0.113.20", ...body },
    serverId === undefined ? {} : { query: { server: serverId } },
  );

const eventFrom = (serverId: string | undefined, path: string, kind: "online" | "offline") =>
  api.internal.live.events.post({ path, event: kind, ...(serverId === undefined ? {} : { server: serverId }) });

describe("placing new streams", () => {
  it("spreads streams over the servers, least loaded first, and shows each one its server's addresses", async () => {
    const session = await createSession();

    const created = [];
    for (const name of ["One", "Two", "Three", "Four"]) created.push(await create(session.headers, name));

    expect(created.map((stream) => stream.ingest.serverId)).toEqual(["a", "b", "a", "b"]);
    const [first, second] = created;
    expect(first?.ingest).toEqual({
      serverId: "a",
      rtmpUrl: "rtmp://a.live.example.com:1935/live",
      rtmpsUrl: null,
      srtUrl: "srt://a.live.example.com:8890",
    });
    expect(second?.ingest.rtmpUrl).toBe("rtmp://b.live.example.com:1935/live");
    expect(second?.publish.rtmpPublishUrl).toBe(
      `rtmp://b.live.example.com:1935/live/${second?.id ?? ""}?pass=${second?.streamKey ?? ""}`,
    );
    expect(second?.publish.srtPublishUrl.startsWith("srt://b.live.example.com:8890?streamid=publish:live/")).toBe(true);
    expect(await serverIdOf(second?.id ?? "")).toBe("b");
  });

  it("counts every organization's streams", async () => {
    await placedStream("a");
    await placedStream("a");
    await placedStream("b");

    const created = await create((await createSession()).headers);

    expect(created.ingest.serverId).toBe("b");
  });

  it("keeps a stream on its server: reads, updates and key resets do not move it", async () => {
    const session = await createSession();
    const stream = await create(session.headers);
    expect(stream.ingest.serverId).toBe("a");
    // Server a now has far more streams than b; the stream stays where its encoder is set up.
    for (let index = 0; index < 3; index++) await placedStream("a");

    const item = liveApi({ id: stream.id });
    const read = await item.get({ headers: session.headers });
    const updated = await item.patch({ name: "Renamed" }, { headers: session.headers });
    const reset = await item["reset-stream-key"].post(undefined, { headers: session.headers });

    expect([read.data?.ingest.serverId, updated.data?.ingest.serverId, reset.data?.ingest.serverId]).toEqual([
      "a",
      "a",
      "a",
    ]);
    expect(reset.data?.publish.rtmpPublishUrl.startsWith("rtmp://a.live.example.com:1935/live/")).toBe(true);
  });

  it("skips a server the operator marked down", async () => {
    useServers(server("a", { down: true }), server("b"));

    const created = await create((await createSession()).headers);

    expect(created.ingest.serverId).toBe("b");
  });

  it("skips a server the cron could not reach, until it answers again", async () => {
    const session = await createSession();
    fake("a").down = true;
    await reconcileLiveStreams();

    expect((await create(session.headers, "While a is down")).ingest.serverId).toBe("b");

    fake("a").down = false;
    await reconcileLiveStreams();
    expect((await create(session.headers, "a is back")).ingest.serverId).toBe("a");
  });

  it("still places a stream when every server is unreachable", async () => {
    await markIngestServerDown("a");
    await markIngestServerDown("b");

    const created = await create((await createSession()).headers);

    expect(created.ingest.serverId).toBe("a");
  });

  it("needs no configuration on a single-server install", async () => {
    // The server the environment gives when LIVE_INGEST_SERVERS is unset.
    const only = defaultServer();
    useServers(only);

    const created = await create((await createSession()).headers);

    expect(created.ingest.serverId).toBe("default");
    expect(created.ingest.rtmpUrl).toBe(`${only.rtmp}/live`);
  });
});

describe("moving streams off servers that left", () => {
  it("places idle streams with no server, or on a removed or drained server; live streams stay", async () => {
    const unplaced = await placedStream(null);
    const removed = await placedStream("c");
    const live = await placedStream("c");
    await moveLiveStream(live.stream.id, "connected");
    const kept = await placedStream("b");
    useServers(server("a", { down: true }), server("b"));
    const drained = await placedStream("a");
    const before = await db
      .select({ updatedAt: liveStreams.updatedAt })
      .from(liveStreams)
      .where(eq(liveStreams.id, unplaced.stream.id));

    await reconcileLiveOnce();

    expect(await serverIdOf(unplaced.stream.id)).toBe("b");
    expect(await serverIdOf(removed.stream.id)).toBe("b");
    expect(await serverIdOf(drained.stream.id)).toBe("b");
    expect(await serverIdOf(kept.stream.id)).toBe("b");
    expect(await serverIdOf(live.stream.id)).toBe("c");
    // Placing a stream is not a change its owner made: updated_at stays.
    const after = await db
      .select({ updatedAt: liveStreams.updatedAt })
      .from(liveStreams)
      .where(eq(liveStreams.id, unplaced.stream.id));
    expect(after).toEqual(before);
  });

  it("tells the owner when a stream moves, since its ingest addresses changed (LIVE-10)", async () => {
    const moved = await placedStream("c");
    const unplaced = await placedStream(null);
    const movedHook = await subscribeToEverything(moved.stream.orgId);
    const unplacedHook = await subscribeToEverything(unplaced.stream.orgId);
    useServers(server("a"), server("b"));

    await reconcileLiveOnce();

    const sent = await eventsSentTo(movedHook);
    expect(sent.map((event) => event.type)).toEqual(["live_stream.updated"]);
    expect(JSON.stringify(sent[0]?.payload)).toContain(`"serverId":"${(await serverIdOf(moved.stream.id)) ?? ""}"`);
    // A first placement is not a move: nothing to tell.
    expect(await eventsSentTo(unplacedHook)).toEqual([]);
  });

  it("does nothing on a single-server install once every stream is placed", async () => {
    useServers(defaultServer());
    const { stream } = await placedStream(null);

    await reconcileLiveOnce();
    await reconcileLiveOnce();

    expect(await serverIdOf(stream.id)).toBe("default");
  });
});

describe("ingest auth on several servers", () => {
  it("lets an encoder publish only on its stream's server", async () => {
    const { stream, streamKey } = await placedStream("a");
    const request = { action: "publish", path: `live/${stream.id}`, password: streamKey };

    expect((await authOn("a", request)).status).toBe(200);
    const elsewhere = await authOn("b", request);
    expect(elsewhere.status).toBe(403);
    expect(elsewhere.error?.value).toEqual({ error: "The live stream publishes to another ingest server" });
  });

  it("does not check the server when MediaMTX does not name one (a single-server install)", async () => {
    const { stream, streamKey } = await placedStream("b");

    const { status } = await authOn(undefined, { action: "publish", path: `live/${stream.id}`, password: streamKey });
    const empty = await authOn("", { action: "publish", path: `live/${stream.id}`, password: streamKey });

    expect([status, empty.status]).toEqual([200, 200]);
  });

  it("refuses a server this install does not know", async () => {
    const { stream, streamKey } = await placedStream("a");

    const { status } = await authOn("x", { action: "publish", path: `live/${stream.id}`, password: streamKey });

    expect(status).toBe(403);
  });

  it("lets the live worker read from any server", async () => {
    const { stream } = await placedStream("a");
    const read = { action: "read", path: `live/${stream.id}`, user: "live-worker", password: "r".repeat(40) };

    expect([(await authOn("a", read)).status, (await authOn("b", read)).status]).toEqual([200, 200]);
  });
});

describe("WebRTC on several servers", () => {
  /** Each server's WebRTC listener (internal network), where the API's WHIP route sends offers. */
  const webrtcA = new FakeWhepServer();
  const webrtcB = new FakeWhepServer();

  beforeAll(async () => {
    await webrtcA.start();
    await webrtcB.start();
  });
  afterAll(async () => {
    await webrtcA.stop();
    await webrtcB.stop();
  });
  beforeEach(() => {
    webrtcA.reset();
    webrtcB.reset();
    useServers(server("a", { webrtcUrl: webrtcA.baseUrl }), server("b", { webrtcUrl: webrtcB.baseUrl }));
  });

  it("sends a browser's offer to the WebRTC listener of the stream's own server", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId, { ingestServerId: "b" });
    const { data } = await liveApi({ id: stream.id })["publish-token"].post(undefined, { headers: session.headers });
    // The same WHIP URL whatever the server: the API's, which knows where the stream publishes.
    expect(data?.whipUrl).toBe(`http://localhost:4001/api/v1/whip/${stream.id}`);

    const response = await app.handle(
      new Request(data?.whipUrl ?? "", {
        method: "POST",
        headers: { "content-type": "application/sdp", authorization: `Bearer ${data?.token ?? ""}` },
        body: "v=0\r\n",
      }),
    );

    expect(response.status).toBe(201);
    expect(await response.text()).toBe(FAKE_ANSWER);
    expect(response.headers.get("location")).toBe(`http://localhost:4001/api/v1/whip/${stream.id}/${FAKE_SESSION_ID}`);
    expect(webrtcA.requests).toHaveLength(0);
    expect(webrtcB.requests.map((each) => [each.method, each.path, each.authorization])).toEqual([
      ["POST", `/live/${stream.id}/whip`, `Bearer ${data?.token ?? ""}`],
    ]);
  });

  it("takes a publish token only on the stream's server, and the worker reads it from there as WebRTC with captions", async () => {
    // A browser session starts like an encoder's, so live captions ride along the same way.
    setAiConfig({
      stt: { baseUrl: "http://stt.invalid/v1", apiKey: "sk-stt", model: "whisper-1" },
      llm: null,
      embeddings: null,
    });
    onTestFinished(() => {
      setAiConfig({ stt: null, llm: null, embeddings: null });
    });
    const { stream } = await placedStream("b", { liveCaptions: true, liveCaptionsLanguage: "es" });
    const { token } = await signPublishToken(stream.id, stream.streamKeyHash, 300);
    const request = { action: "publish", path: `live/${stream.id}`, protocol: "webrtc", token };

    expect((await authOn("b", request)).status).toBe(200);
    const elsewhere = await authOn("a", request);
    expect(elsewhere.status).toBe(403);
    expect(elsewhere.error?.value).toEqual({ error: "The live stream publishes to another ingest server" });

    fake("b").publish(stream.id, new Date(0), "webRTCSession");
    const { data } = await eventFrom("b", `live/${stream.id}`, "online");

    expect(data).toEqual({ outcome: "connected" });
    const job = await liveQueue.getJob(liveJobId((await openSessionId(stream.id)) ?? "", 1));
    expect(job?.data.protocol).toBe("webrtc");
    expect(job?.data.ingest).toEqual({ serverId: "b", host: "mediamtx-b", rtspPort: 8554, hlsPort: 8888 });
    expect(job?.data.captions).toEqual({ language: "es" });
  });

  it("runs a browser session on a low-latency stream at low latency, like an encoder's", async () => {
    // WHIP is standard mode only, and the worker re-encodes the ladder at either latency, so
    // `latency: low` needs nothing of the browser: the job carries both, side by side.
    const { stream } = await placedStream("b", { latency: "low" });
    const { token } = await signPublishToken(stream.id, stream.streamKeyHash, 300);
    const request = { action: "publish", path: `live/${stream.id}`, protocol: "webrtc", token };
    expect((await authOn("b", request)).status).toBe(200);

    fake("b").publish(stream.id, new Date(0), "webRTCSession");
    expect((await eventFrom("b", `live/${stream.id}`, "online")).data).toEqual({ outcome: "connected" });

    const job = await liveQueue.getJob(liveJobId((await openSessionId(stream.id)) ?? "", 1));
    expect(job?.data).toMatchObject({ protocol: "webrtc", latency: "low", mode: "standard" });
    expect(job?.data.captions).toBeUndefined();
  });

  it("refuses a browser publish to a rendition path, which only the live worker may publish", async () => {
    const { stream } = await placedStream("b", { latency: "low" });
    const { token } = await signPublishToken(stream.id, stream.streamKeyHash, 300);
    const { status } = await authOn("b", {
      action: "publish",
      path: `live/${stream.id}/720p`,
      protocol: "webrtc",
      token,
    });
    expect(status).toBe(401);
  });
});

describe("ingest events on several servers", () => {
  it("connects the stream from its own server and queues a job that names that server and carries its DVR window", async () => {
    const { stream } = await placedStream("b", { mode: "passthrough", dvrWindowSeconds: 1800 });
    fake("b").publish(stream.id);

    const { data } = await eventFrom("b", `live/${stream.id}`, "online");

    expect(data).toEqual({ outcome: "connected" });
    const job = await liveQueue.getJob(liveJobId((await openSessionId(stream.id)) ?? "", 1));
    expect(job?.data.ingest).toEqual({ serverId: "b", host: "mediamtx-b", rtspPort: 8554, hlsPort: 8888 });
    expect(job?.data.dvrWindowSeconds).toBe(1800);
  });

  it("asks the stream's own server even when the hook does not say which one called", async () => {
    const { stream } = await placedStream("b");
    fake("b").publish(stream.id);

    expect((await eventFrom(undefined, `live/${stream.id}`, "online")).data).toEqual({ outcome: "connected" });
    expect((await eventFrom("", `live/${stream.id}`, "online")).data).toEqual({ outcome: "unchanged" });
  });

  it("disconnects a publisher on another server and leaves the stream alone", async () => {
    const { stream } = await placedStream("a");
    fake("a").publish(stream.id);
    await eventFrom("a", `live/${stream.id}`, "online");
    const intruder = fake("b").publish(stream.id);

    const { data } = await eventFrom("b", `live/${stream.id}`, "online");
    const offlineThere = await eventFrom("b", `live/${stream.id}`, "offline");

    expect(data).toEqual({ outcome: "kicked" });
    expect(fake("b").kicked).toEqual([intruder]);
    expect(offlineThere.data).toEqual({ outcome: "unchanged" });
    expect(await statusOf(stream.id)).toBe("connected");
  });

  it("answers 400 to a server this install does not know", async () => {
    const { stream } = await placedStream("a");

    expect((await eventFrom("x", `live/${stream.id}`, "online")).status).toBe(400);
  });
});

describe("reconciliation on several servers", () => {
  it("reads each stream from its own server", async () => {
    const onA = await placedStream("a");
    const onB = await placedStream("b");
    await moveLiveStream(onA.stream.id, "connected");
    await moveLiveStream(onB.stream.id, "connected");
    fake("a").publish(onA.stream.id);
    fake("b").publish(onB.stream.id);

    const { counts, unreachable } = await reconcileLiveStreams();

    expect(counts).toEqual({ unchanged: 2 });
    expect(unreachable).toEqual([]);
    expect([await statusOf(onA.stream.id), await statusOf(onB.stream.id)]).toEqual(["connected", "connected"]);
  });

  it("disconnects a stream's publisher from a server it is not placed on", async () => {
    const { stream } = await placedStream("a");
    await moveLiveStream(stream.id, "connected");
    fake("a").publish(stream.id);
    const intruder = fake("b").publish(stream.id);

    const { counts } = await reconcileLiveStreams();

    expect(counts).toEqual({ kicked: 1, unchanged: 1 });
    expect(fake("b").kicked).toEqual([intruder]);
    expect(fake("a").kicked).toEqual([]);
    expect(await statusOf(stream.id)).toBe("connected");
  });

  it("leaves the streams of an unreachable server alone and marks it down", async () => {
    const onA = await placedStream("a", { reconnectWindowSeconds: 0 });
    const onB = await placedStream("b", { reconnectWindowSeconds: 0 });
    await moveLiveStream(onA.stream.id, "connected");
    await moveLiveStream(onB.stream.id, "connected");
    fake("b").down = true;

    const { counts, unreachable } = await reconcileLiveStreams();

    expect(unreachable).toEqual(["b"]);
    // a answered: its stream has no publisher there, so it ends. Nothing is known about b's.
    expect(counts).toEqual({ idle: 1 });
    expect([await statusOf(onA.stream.id), await statusOf(onB.stream.id)]).toEqual(["idle", "connected"]);
    expect(await redis.get("live:ingest:down:b")).toBe("1");
  });

  it("ends a session whose server stayed unreachable past twice its reconnect window (LIVE-09)", async () => {
    const { stream } = await placedStream("b", { reconnectWindowSeconds: 90 });
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "active");
    fake("b").down = true;
    const start = new Date();

    await reconcileLiveStreams(undefined, start);
    await reconcileLiveStreams(undefined, new Date(start.getTime() + 179_000));
    expect(await statusOf(stream.id)).toBe("active");

    const { counts } = await reconcileLiveStreams(undefined, new Date(start.getTime() + 180_000));

    expect(counts.idle).toBe(1);
    expect(await statusOf(stream.id)).toBe("idle");
    expect(await sessionOf(stream.id)).toMatchObject({
      endReason: "error",
      endMessage: "The ingest server could not be reached",
    });
  });

  it("forgets an outage once the server answers again", async () => {
    const { stream } = await placedStream("b", { reconnectWindowSeconds: 0 });
    await moveLiveStream(stream.id, "connected");
    fake("b").publish(stream.id);
    const start = new Date();
    fake("b").down = true;
    await reconcileLiveStreams(undefined, start);
    fake("b").down = false;
    await reconcileLiveStreams(undefined, new Date(start.getTime() + 60_000));
    fake("b").down = true;

    await reconcileLiveStreams(undefined, new Date(start.getTime() + 150_000));

    expect(await statusOf(stream.id)).toBe("connected");
  });
});

/** The stream's (one) session. */
async function sessionOf(liveStreamId: string) {
  const [session] = await db.select().from(liveSessions).where(eq(liveSessions.liveStreamId, liveStreamId));
  return session;
}

describe("recordings on several servers", () => {
  it("turns recording on in the MediaMTX the stream publishes to, and nowhere else", async () => {
    const { stream } = await placedStream("b");
    fake("b").publish(stream.id);

    await eventFrom("b", `live/${stream.id}`, "online");

    expect(fake("b").records(stream.id)).toBe(true);
    expect(fake("a").records(stream.id)).toBe(false);
    // The session remembers where it records, for the worker that saves it.
    expect((await sessionOf(stream.id))?.ingestServerId).toBe("b");
  });

  it("keeps recording on the stream's server and drops a configuration left on another one", async () => {
    const { stream } = await placedStream("b");
    fake("b").publish(stream.id);
    await eventFrom("b", `live/${stream.id}`, "online");
    await fake("a").startRecording(`live/${stream.id}`);

    await reconcileLiveStreams();

    expect(fake("b").records(stream.id)).toBe(true);
    expect(fake("a").records(stream.id)).toBe(false);
  });

  it("drops the recording on the stream's server once its session is over", async () => {
    const { stream } = await placedStream("a", { reconnectWindowSeconds: 0 });
    fake("a").publish(stream.id);
    await eventFrom("a", `live/${stream.id}`, "online");
    fake("a").stop(stream.id);
    await eventFrom("a", `live/${stream.id}`, "offline");

    await reconcileLiveStreams();

    expect(fake("a").records(stream.id)).toBe(false);
  });

  it("queues an ended session's recording for the workers of the server that recorded it", async () => {
    const { stream } = await placedStream("b", { reconnectWindowSeconds: 0 });
    fake("b").publish(stream.id);
    await eventFrom("b", `live/${stream.id}`, "online");
    const sessionId = (await openSessionId(stream.id)) ?? "";
    fake("b").stop(stream.id);

    await eventFrom("b", `live/${stream.id}`, "offline");

    expect(await statusOf(stream.id)).toBe("idle");
    expect((await liveRecordingQueueFor("b").getJob(sessionId))?.data).toMatchObject({ sessionId });
    expect(await liveRecordingQueueFor("a").getJob(sessionId)).toBeUndefined();
    expect(await liveRecordingQueueFor("default").getJob(sessionId)).toBeUndefined();
  });

  it("refuses a new session only on the server whose recordings volume is full", async () => {
    const onA = await placedStream("a");
    const onB = await placedStream("b");
    await redis.set(liveRecordingDiskKey("b"), JSON.stringify({ full: true }), "EX", 30);

    const publishA = await authOn("a", { action: "publish", path: `live/${onA.stream.id}`, password: onA.streamKey });
    const publishB = await authOn("b", { action: "publish", path: `live/${onB.stream.id}`, password: onB.streamKey });

    expect(publishA.status).toBe(200);
    expect(publishB.status).toBe(403);
    expect(publishB.error?.value).toEqual({ error: "Recording storage is nearly full" });
  });
});

describe("playback with several live workers", () => {
  const workers = [new FakeLiveWorker(), new FakeLiveWorker()];

  afterAll(async () => {
    await Promise.all(workers.map((worker) => worker.stop()));
  });

  it("proxies each stream from the worker that owns it", async () => {
    await Promise.all(workers.map((worker) => worker.start()));
    const streams = [];
    for (const [index, worker] of workers.entries()) {
      const { stream } = await placedStream(index === 0 ? "a" : "b", { visibility: "public" });
      await moveLiveStream(stream.id, "connected");
      await moveLiveStream(stream.id, "active");
      worker.playlist(
        stream.id,
        "index.m3u8",
        `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nworker-${String(index)}.m3u8\n`,
      );
      worker.playlist(stream.id, `worker-${String(index)}.m3u8`, "#EXTM3U\n");
      await worker.own(stream.id);
      streams.push(stream);
    }

    const masters = await Promise.all(
      streams.map(async (stream) => {
        const response = await app.handle(
          new Request(`http://localhost:4001/api/v1/playback/${stream.playbackId}/master.m3u8`),
        );
        return { status: response.status, body: await response.text() };
      }),
    );

    expect(masters.map((master) => master.status)).toEqual([200, 200]);
    expect(masters[0]?.body).toContain("worker-0.m3u8");
    expect(masters[1]?.body).toContain("worker-1.m3u8");
    const [first, second] = streams;
    expect(workers[0]?.requestsFor(first?.id ?? "", "index.m3u8")).toHaveLength(1);
    expect(workers[0]?.requestsFor(second?.id ?? "", "index.m3u8")).toHaveLength(0);
    expect(workers[1]?.requestsFor(second?.id ?? "", "index.m3u8")).toHaveLength(1);
  });
});
