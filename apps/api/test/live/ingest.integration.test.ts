import type { LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";
import type { LiveJobData } from "@vidcastx/queue/types";
import { utcDay } from "@server/analytics/collect";
import { ONLINE_GRACE_MS, reconcileLiveStreams } from "@server/live/ingest-sync";
import { moveLiveStream } from "@server/live/lifecycle";
import { MEDIAMTX_API_USER, setMediaMtxClient } from "@server/live/mediamtx";
import { signPublishToken } from "@server/live/publish-token";
import { liveSettings } from "@server/live/settings";
import { generateStreamKey } from "@server/live/stream-key";
import { dispatcherCronPlugin, reconcileLiveOnce } from "@server/modules/internal/cron";
import {
  liveAuthCallerRateLimiter,
  liveAuthRateLimiter,
  liveEventsRateLimiter,
} from "@server/modules/internal/rate-limiter";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished } from "vitest";

import { and, asc, eq, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { organizationLimits } from "@vidcastx/database/schema/organization-limits-schema";
import { organizationUsageDaily } from "@vidcastx/database/schema/usage-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { liveQueue, Worker } from "@vidcastx/queue";
import { LIVE_ENDED_CHANNEL, liveCapacityKey, liveEndedKey, liveJobId, QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { api, useTestApp } from "../helpers/app";
import { createOrganization, createSession } from "../helpers/auth";
import { FakeMediaMtx } from "./fake-mediamtx";
import { eventsSentTo, insertLiveStream, subscribeToEverything, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

const READ_SECRET = "r".repeat(40);
let mediaMtx = new FakeMediaMtx();

/** Messages published on `live:ended` (pub/sub spans Redis databases: other files' sessions may show up too). */
// Connected before it subscribes: a SUBSCRIBE sent while the connection's ready check (INFO) is still
// pending makes Redis refuse the check, and the connection drops the subscription.
const subscriber = redis.duplicate({ lazyConnect: true });
const endedMessages: string[] = [];

beforeAll(async () => {
  // The schedules start with the import: a real reconciler tick would take the lock, or write during a reset.
  for (const job of Object.values(dispatcherCronPlugin.store.cron)) job.stop();
  await subscriber.connect();
  await subscriber.subscribe(LIVE_ENDED_CHANNEL);
  subscriber.on("message", (_channel: string, message: string) => {
    endedMessages.push(message);
  });
});

afterAll(async () => {
  await subscriber.quit();
  await liveQueue.obliterate({ force: true });
});

beforeEach(async () => {
  mediaMtx = new FakeMediaMtx();
  setMediaMtxClient(mediaMtx);
  await liveAuthRateLimiter.clear();
  await liveAuthCallerRateLimiter.clear();
  await liveEventsRateLimiter.clear();
  liveSettings.readSecret = READ_SECRET;
  endedMessages.length = 0;
  await liveQueue.obliterate({ force: true });
  await redis.del("live-reconciler:lock");
});

afterEach(() => {
  liveSettings.readSecret = undefined;
});

/** A stream whose key the test knows. */
async function streamWithKey(orgId: string, overrides: Partial<typeof liveStreams.$inferInsert> = {}) {
  const id = generateId("ls");
  const { streamKey, hash } = generateStreamKey(id);
  const stream = await insertLiveStream(orgId, { id, streamKeyHash: hash, ...overrides });
  return { stream, streamKey };
}

async function statusOf(liveStreamId: string): Promise<LiveStreamStatus | undefined> {
  const [row] = await db
    .select({ status: liveStreams.status })
    .from(liveStreams)
    .where(eq(liveStreams.id, liveStreamId));
  return row?.status;
}

async function sessionsOf(liveStreamId: string) {
  return db
    .select()
    .from(liveSessions)
    .where(eq(liveSessions.liveStreamId, liveStreamId))
    .orderBy(asc(liveSessions.startedAt));
}

async function openSession(liveStreamId: string) {
  const [session] = await db
    .select()
    .from(liveSessions)
    .where(and(eq(liveSessions.liveStreamId, liveStreamId), isNull(liveSessions.endedAt)));
  return session;
}

/** Make the stream's last status change `seconds` old (the reconnect window counts from it). */
async function ageStatus(liveStreamId: string, seconds: number): Promise<void> {
  // Raw SQL: Drizzle's `$onUpdate` would set updated_at back to now.
  await db.execute(
    sql`UPDATE live_stream SET status_changed_at = now() - make_interval(secs => ${seconds}) WHERE id = ${liveStreamId}`,
  );
}

/** A promise and the function that resolves it. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = noop;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function noop(): void {
  // Replaced by the promise's resolver before anyone calls it.
}

const auth = (body: {
  action: string;
  path: string;
  user?: string | undefined;
  password?: string | undefined;
  token?: string;
  protocol?: string;
  ip?: string;
}) => api.internal.live.auth.post({ protocol: "rtmp", ip: "203.0.113.10", ...body });

/** One reconciliation pass over the install's ingest servers; what it did. */
async function reconcile(now?: Date) {
  return (await reconcileLiveStreams(liveSettings.ingestServers, now)).counts;
}

const event = (path: string, kind: "online" | "offline") => api.internal.live.events.post({ path, event: kind });

describe("POST /internal/live/auth: publish", () => {
  it("allows the stream's own key on its own path", async () => {
    const { stream, streamKey } = await streamWithKey(await createOrganization());

    const { status, data } = await auth({ action: "publish", path: `live/${stream.id}`, password: streamKey });

    expect(status).toBe(200);
    expect(data).toEqual({ allowed: true });
  });

  it("refuses a wrong secret, another stream's key, a key in the path and no key", async () => {
    const orgId = await createOrganization();
    const { stream, streamKey } = await streamWithKey(orgId);
    const other = await streamWithKey(orgId);
    const wrongSecret = `${stream.id}_${"x".repeat(32)}`;

    const attempts = [
      { action: "publish", path: `live/${stream.id}`, password: wrongSecret },
      { action: "publish", path: `live/${stream.id}`, password: other.streamKey },
      { action: "publish", path: `live/${streamKey}`, password: streamKey },
      { action: "publish", path: `live/${stream.id}`, password: "" },
      { action: "publish", path: `live/${stream.id}`, password: "not-a-key" },
    ];
    for (const attempt of attempts) {
      const { status, error } = await auth(attempt);
      expect(status).toBe(401);
      expect(JSON.stringify(error?.value)).not.toContain(streamKey);
    }
  });

  it("refuses a disabled stream, and a stream that is already live", async () => {
    const orgId = await createOrganization();
    const disabled = await streamWithKey(orgId, { status: "disabled" });
    const connected = await streamWithKey(orgId, { status: "connected" });
    const active = await streamWithKey(orgId, { status: "active" });

    for (const { stream, streamKey } of [disabled, connected, active]) {
      const { status } = await auth({ action: "publish", path: `live/${stream.id}`, password: streamKey });
      expect(status).toBe(403);
    }
  });

  it("takes the encoder back during the reconnect window", async () => {
    const { stream, streamKey } = await streamWithKey(await createOrganization(), { status: "disconnected" });

    const { status } = await auth({ action: "publish", path: `live/${stream.id}`, password: streamKey });

    expect(status).toBe(200);
  });

  it("refuses a new session once the organization used its live hours, but takes a reconnect back", async () => {
    const orgId = await createOrganization();
    await db.insert(organizationLimits).values({ orgId, maxLiveHoursPerMonth: 1 });
    await db.insert(organizationUsageDaily).values({ orgId, day: utcDay(new Date()), liveSeconds: 3600 });
    const idle = await streamWithKey(orgId);
    const dropped = await streamWithKey(orgId, { status: "disconnected" });

    const refused = await auth({ action: "publish", path: `live/${idle.stream.id}`, password: idle.streamKey });
    expect(refused.status).toBe(403);
    expect(JSON.stringify(refused.error?.value)).toMatch(/live hours/);
    const back = await auth({ action: "publish", path: `live/${dropped.stream.id}`, password: dropped.streamKey });
    expect(back.status).toBe(200);
  });

  it("refuses every encoder while live streaming is off", async () => {
    const { stream, streamKey } = await streamWithKey(await createOrganization());
    liveSettings.enabled = false;

    const { status } = await auth({ action: "publish", path: `live/${stream.id}`, password: streamKey });

    expect(status).toBe(403);
  });
});

async function tokenFor(stream: { id: string; streamKeyHash: string }, ttlSeconds = 300, now?: Date) {
  return (await signPublishToken(stream.id, stream.streamKeyHash, ttlSeconds, now)).token;
}

const whip = (path: string, credentials: { token?: string; password?: string; user?: string }) =>
  auth({ action: "publish", path, protocol: "webrtc", ...credentials });

describe("POST /internal/live/auth: WebRTC (WHIP) publish", () => {
  it("allows a publish token for the stream, as the bearer token or as the password", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    const token = await tokenFor(stream);

    expect((await whip(`live/${stream.id}`, { token })).status).toBe(200);
    expect((await whip(`live/${stream.id}`, { user: "browser", password: token })).status).toBe(200);
  });

  it("refuses the stream key, another stream's token, an expired token and no token", async () => {
    const orgId = await createOrganization();
    const { stream, streamKey } = await streamWithKey(orgId);
    const other = await streamWithKey(orgId);
    const expired = await tokenFor(stream, 60, new Date(Date.now() - 10 * 60 * 1000));

    const attempts = [
      { token: streamKey },
      { password: streamKey },
      { token: await tokenFor(other.stream) },
      { token: expired },
      { token: "not-a-jwt" },
      {},
    ];
    for (const attempt of attempts) {
      const { status, error } = await whip(`live/${stream.id}`, attempt);
      expect(status).toBe(401);
      expect(JSON.stringify(error?.value)).toContain("Invalid publish token");
    }
  });

  it("refuses a playback token minted for the same stream", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    const { token } = await signPlaybackToken(stream.playbackId, 300);

    expect((await whip(`live/${stream.id}`, { token })).status).toBe(401);
  });

  it("refuses a publish token over RTMP and SRT, where only the stream key works", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    const token = await tokenFor(stream);

    for (const protocol of ["rtmp", "srt"]) {
      const { status } = await auth({ action: "publish", path: `live/${stream.id}`, protocol, token, password: token });
      expect(status).toBe(401);
    }
  });

  it("voids tokens minted before the stream key was reset", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    const token = await tokenFor(stream);
    const { hash } = generateStreamKey(stream.id);
    await db.update(liveStreams).set({ streamKeyHash: hash }).where(eq(liveStreams.id, stream.id));

    expect((await whip(`live/${stream.id}`, { token })).status).toBe(401);
  });

  it("refuses a disabled stream and a stream that is already live", async () => {
    const orgId = await createOrganization();
    for (const status of ["disabled", "connected", "active"] as const) {
      const { stream } = await streamWithKey(orgId, { status });
      expect((await whip(`live/${stream.id}`, { token: await tokenFor(stream) })).status).toBe(403);
    }
  });

  it("refuses a passthrough stream: browsers send Opus audio that passthrough cannot copy into HLS", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { mode: "passthrough" });

    const { status, error } = await whip(`live/${stream.id}`, { token: await tokenFor(stream) });

    expect(status).toBe(403);
    expect(JSON.stringify(error?.value)).toContain("standard-mode");
  });

  it("does not let a publish token read", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    const token = await tokenFor(stream);

    const { status } = await auth({ action: "read", path: `live/${stream.id}`, protocol: "webrtc", token });

    expect(status).toBe(401);
  });
});

describe("POST /internal/live/auth: read and other actions", () => {
  it("lets only the live worker read, with the read secret", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    const path = `live/${stream.id}`;

    expect((await auth({ action: "read", path, user: "live-worker", password: READ_SECRET })).status).toBe(200);
    expect((await auth({ action: "read", path, user: "live-worker", password: "wrong" })).status).toBe(401);
    expect((await auth({ action: "read", path, user: "viewer", password: READ_SECRET })).status).toBe(401);
    // MediaMTX's first, credential-less RTSP request.
    expect((await auth({ action: "read", path })).status).toBe(401);
    expect((await auth({ action: "read", path: "other", user: "live-worker", password: READ_SECRET })).status).toBe(
      401,
    );
  });

  it("lets only the live worker publish a stream's renditions (low latency)", async () => {
    const { stream, streamKey } = await streamWithKey(await createOrganization());
    const path = `live/${stream.id}/720p`;
    const publish = (user: string | undefined, password: string | undefined, target = path) =>
      // An address of its own: these refusals must not count against the other tests' rate limit.
      auth({ action: "publish", path: target, protocol: "rtsp", user, password, ip: "203.0.113.77" });

    expect((await publish("live-worker", READ_SECRET)).status).toBe(200);
    expect((await publish("live-worker", "wrong")).status).toBe(401);
    expect((await publish("encoder", READ_SECRET)).status).toBe(401);
    // The stream key is for the encoder's own path only.
    expect((await publish(undefined, streamKey)).status).toBe(401);
    expect((await publish(undefined, undefined)).status).toBe(401);
    expect((await publish("live-worker", READ_SECRET, `live/${stream.id}/720p/extra`)).status).toBe(401);
    expect((await publish("live-worker", READ_SECRET, `live/${stream.id}/720P`)).status).toBe(401);
    // The encoder's path stays the encoder's: the worker cannot publish there.
    expect((await publish("live-worker", READ_SECRET, `live/${stream.id}`)).status).toBe(401);
  });

  it("refuses reads when no read secret is configured", async () => {
    liveSettings.readSecret = undefined;
    const { stream } = await streamWithKey(await createOrganization());

    const { status } = await auth({ action: "read", path: `live/${stream.id}`, user: "live-worker", password: "" });

    expect(status).toBe(401);
  });

  it("lets only the API's own user into MediaMTX's control API (LIVE-05)", async () => {
    const { streamKey } = await streamWithKey(await createOrganization());

    expect((await auth({ action: "api", path: "", user: MEDIAMTX_API_USER, password: READ_SECRET })).status).toBe(200);
    const refused = [
      { user: MEDIAMTX_API_USER, password: "x".repeat(40) },
      { user: "live-worker", password: READ_SECRET },
      { user: "", password: "" },
      { user: MEDIAMTX_API_USER, password: streamKey },
    ];
    for (const credentials of refused) {
      expect((await auth({ action: "api", path: "", ...credentials })).status).toBe(401);
    }
  });

  it("refuses the control API to everyone while no read secret is configured", async () => {
    liveSettings.readSecret = undefined;

    expect((await auth({ action: "api", path: "", user: MEDIAMTX_API_USER, password: "" })).status).toBe(401);
  });

  it("refuses playback, metrics and every other action", async () => {
    const { stream, streamKey } = await streamWithKey(await createOrganization());

    for (const action of ["playback", "api", "metrics", "pprof"]) {
      const { status } = await auth({ action, path: `live/${stream.id}`, user: "live-worker", password: streamKey });
      expect(status).toBe(401);
    }
  });
});

describe("POST /internal/live/auth: rate limit", () => {
  it("blocks an encoder address after 10 refused attempts a minute, even with the right key", async () => {
    const { stream, streamKey } = await streamWithKey(await createOrganization());
    const path = `live/${stream.id}`;

    const statuses: number[] = [];
    for (let index = 0; index < 10; index++) {
      statuses.push((await auth({ action: "publish", path, password: `${stream.id}_${"x".repeat(32)}` })).status);
    }
    statuses.push((await auth({ action: "publish", path, password: streamKey })).status);

    expect(statuses.slice(0, 10).every((code) => code === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
    // Another encoder behind the same MediaMTX is not affected.
    expect((await auth({ action: "publish", path, password: streamKey, ip: "203.0.113.11" })).status).toBe(200);
  });

  it("does not count allowed requests or credential-less challenges", async () => {
    const { stream, streamKey } = await streamWithKey(await createOrganization());
    const path = `live/${stream.id}`;

    for (let index = 0; index < 12; index++) {
      expect((await auth({ action: "read", path })).status).toBe(401);
      expect((await auth({ action: "read", path, user: "live-worker", password: READ_SECRET })).status).toBe(200);
    }
    expect((await auth({ action: "publish", path, password: streamKey })).status).toBe(200);
  });

  it("limits a caller that reports a new encoder address on every attempt (LIVE-24)", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    const path = `live/${stream.id}`;
    const wrong = `${stream.id}_${"x".repeat(32)}`;

    for (let index = 0; index < 120; index++) {
      const ip = `198.51.100.${String(index % 250)}-${String(index)}`;
      expect((await auth({ action: "publish", path, password: wrong, ip })).status).toBe(401);
    }

    expect((await auth({ action: "publish", path, password: wrong, ip: "192.0.2.1" })).status).toBe(429);
  });
});

describe("POST /internal/live/events: rate limit (LIVE-24)", () => {
  it("answers 429 after 600 calls a minute from one caller", async () => {
    // Test requests have no socket address: the route keys them as "unknown".
    for (let index = 0; index < 599; index++) await liveEventsRateLimiter.isAllowed("unknown");
    const { stream } = await streamWithKey(await createOrganization());

    expect((await event(`live/${stream.id}`, "offline")).status).toBe(200);
    expect((await event(`live/${stream.id}`, "offline")).status).toBe(429);
  });
});

describe("POST /internal/live/events", () => {
  it("connects the stream on online: opens a session, queues the live job and sends live_stream.connected", async () => {
    const orgId = await createOrganization();
    const endpoint = await subscribeToEverything(orgId);
    const { stream } = await streamWithKey(orgId, { mode: "passthrough" });
    mediaMtx.publish(stream.id);

    const { status, data } = await event(`live/${stream.id}`, "online");

    expect(status).toBe(200);
    expect(data).toEqual({ outcome: "connected" });
    expect(await statusOf(stream.id)).toBe("connected");
    const session = await openSession(stream.id);
    expect(session).toBeDefined();
    expect(session?.connections).toBe(1);
    const job = await liveQueue.getJob(liveJobId(session?.id ?? "", 1));
    expect(job?.data).toEqual({
      streamId: stream.id,
      sessionId: session?.id,
      connection: 1,
      orgId,
      mode: "passthrough",
      latency: "standard",
      // A single-server install: the worker reads from its own MEDIAMTX_HOST.
      ingest: { serverId: "default" },
      dvrWindowSeconds: 0,
      protocol: "rtmp",
    });
    expect((await eventsSentTo(endpoint)).map((e) => e.type)).toEqual(["live_stream.connected"]);
  });

  it("gives the session and its job the stream's latency, which a later change does not touch", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { latency: "low" });
    mediaMtx.publish(stream.id);

    await event(`live/${stream.id}`, "online");
    await db.update(liveStreams).set({ latency: "standard" }).where(eq(liveStreams.id, stream.id));
    await liveQueue.obliterate({ force: true });
    await event(`live/${stream.id}`, "online");

    const session = await openSession(stream.id);
    expect(session?.latency).toBe("low");
    expect((await liveQueue.getJob(liveJobId(session?.id ?? "", 1)))?.data).toMatchObject({
      mode: "standard",
      latency: "low",
    });
  });

  it("queues the stream's DVR window with the job", async () => {
    const orgId = await createOrganization();
    const { stream } = await streamWithKey(orgId, { dvrWindowSeconds: 7200 });
    mediaMtx.publish(stream.id);

    await event(`live/${stream.id}`, "online");

    const session = await openSession(stream.id);
    const job = await liveQueue.getJob(liveJobId(session?.id ?? "", 1));
    expect(job?.data).toMatchObject({ streamId: stream.id, mode: "standard", dvrWindowSeconds: 7200 });
  });

  it("ignores a repeated online event but keeps the job queued", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    await liveQueue.obliterate({ force: true });

    const { data } = await event(`live/${stream.id}`, "online");

    expect(data).toEqual({ outcome: "unchanged" });
    expect(await sessionsOf(stream.id)).toHaveLength(1);
    expect(await liveQueue.getJob(liveJobId((await openSession(stream.id))?.id ?? "", 1))).toBeDefined();
  });

  it("does not trust the event: an online call for a path MediaMTX does not have changes nothing", async () => {
    const { stream } = await streamWithKey(await createOrganization());

    const { data } = await event(`live/${stream.id}`, "online");

    expect(data).toEqual({ outcome: "unchanged" });
    expect(await statusOf(stream.id)).toBe("idle");
    expect(await sessionsOf(stream.id)).toHaveLength(0);
  });

  it("on offline, keeps the session open for the reconnect window and tells the worker", async () => {
    const orgId = await createOrganization();
    const endpoint = await subscribeToEverything(orgId);
    const { stream } = await streamWithKey(orgId, { reconnectWindowSeconds: 60 });
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    await moveLiveStream(stream.id, "active");
    const session = await openSession(stream.id);
    mediaMtx.stop(stream.id);

    const { data } = await event(`live/${stream.id}`, "offline");

    expect(data).toEqual({ outcome: "disconnected" });
    expect(await statusOf(stream.id)).toBe("disconnected");
    expect((await openSession(stream.id))?.id).toBe(session?.id);
    expect(await redis.get(liveEndedKey(session?.id ?? ""))).toBe("1");
    expect(await redis.ttl(liveEndedKey(session?.id ?? ""))).toBeGreaterThan(3500);
    await expect.poll(() => endedMessages).toContain(session?.id);
    expect((await eventsSentTo(endpoint)).map((e) => e.type)).toEqual([
      "live_stream.connected",
      "live_stream.active",
      "live_stream.disconnected",
    ]);
  });

  it("resumes the same session when the encoder comes back within the window", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    const session = await openSession(stream.id);
    mediaMtx.stop(stream.id);
    await event(`live/${stream.id}`, "offline");
    // The worker finished the job when the input went away.
    await liveQueue.obliterate({ force: true });

    mediaMtx.publish(stream.id);
    const { data } = await event(`live/${stream.id}`, "online");

    expect(data).toEqual({ outcome: "connected" });
    expect(await sessionsOf(stream.id)).toHaveLength(1);
    expect(await redis.get(liveEndedKey(session?.id ?? ""))).toBeNull();
    // The session's second connection: a job of its own.
    expect((await openSession(stream.id))?.connections).toBe(2);
    expect((await liveQueue.getJob(liveJobId(session?.id ?? "", 2)))?.data.connection).toBe(2);
  });

  it("starts the next connection's job on a reconnect while the previous job is still finishing", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { reconnectWindowSeconds: 60 });
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    const sessionId = (await openSession(stream.id))?.id ?? "";
    const first = liveJobId(sessionId, 1);
    const second = liveJobId(sessionId, 2);

    // A live worker whose first job is still finishing (FFmpeg stopping, output lingering) when the encoder is back.
    const finishing = deferred();
    const started: string[] = [];
    const startedData: LiveJobData[] = [];
    const worker = new Worker<LiveJobData>(
      QUEUES.LIVE,
      async (job) => {
        started.push(job.id ?? "");
        startedData.push(job.data);
        if (job.data.connection === 1) await finishing.promise;
      },
      { connection: redis, concurrency: 2 },
    );
    try {
      await expect.poll(() => started).toEqual([first]);
      mediaMtx.stop(stream.id);
      await event(`live/${stream.id}`, "offline");
      mediaMtx.publish(stream.id);

      const { data } = await event(`live/${stream.id}`, "online");

      expect(data).toEqual({ outcome: "connected" });
      expect(await (await liveQueue.getJob(first))?.getState()).toBe("active");
      await expect.poll(() => started).toEqual([first, second]);
      // The second job may already be done and removed, so check what the worker was handed.
      expect(startedData[1]).toMatchObject({ sessionId, connection: 2 });
      expect(await sessionsOf(stream.id)).toHaveLength(1);
    } finally {
      finishing.resolve();
      await worker.close();
    }
  });

  it("ends the session at once on offline when the stream has no reconnect window", async () => {
    const orgId = await createOrganization();
    const endpoint = await subscribeToEverything(orgId);
    const { stream } = await streamWithKey(orgId, { reconnectWindowSeconds: 0 });
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    const session = await openSession(stream.id);
    mediaMtx.stop(stream.id);

    const { data } = await event(`live/${stream.id}`, "offline");

    expect(data).toEqual({ outcome: "idle" });
    expect(await statusOf(stream.id)).toBe("idle");
    expect((await sessionsOf(stream.id))[0]).toMatchObject({ endReason: "disconnected" });
    expect(await redis.get(liveEndedKey(session?.id ?? ""))).toBe("1");
    await expect.poll(() => endedMessages).toContain(session?.id);
    expect((await eventsSentTo(endpoint)).map((e) => e.type)).toEqual([
      "live_stream.connected",
      "video.created",
      "live_session.ended",
      "live_stream.idle",
    ]);
  });

  it("disconnects a publisher of a disabled stream", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { status: "disabled" });
    const source = mediaMtx.publish(stream.id);

    const { data } = await event(`live/${stream.id}`, "online");

    expect(data).toEqual({ outcome: "kicked" });
    expect(mediaMtx.kicked).toEqual([source]);
    expect(await statusOf(stream.id)).toBe("disabled");
  });

  it("disconnects a publisher of a stream that no longer exists", async () => {
    const id = generateId("ls");
    const source = mediaMtx.publish(id);

    const { data } = await event(`live/${id}`, "online");

    expect(data).toEqual({ outcome: "kicked" });
    expect(mediaMtx.kicked).toEqual([source]);
  });

  it("answers 503 when MediaMTX cannot be asked, and changes nothing", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    mediaMtx.publish(stream.id);
    mediaMtx.down = true;

    const { status } = await event(`live/${stream.id}`, "online");

    expect(status).toBe(503);
    expect(await statusOf(stream.id)).toBe("idle");
  });

  it("answers 400 for a path that is not a live stream's and 404 while live is off", async () => {
    expect((await event("cam1", "online")).status).toBe(400);
    liveSettings.enabled = false;
    expect((await event("live/ls_V1StGXR8Z5jdHi6BmyT2a", "online")).status).toBe(404);
  });
});

describe("reconciliation", () => {
  const NOW = new Date("2026-12-09T12:00:00.000Z");

  it("finishes a stream whose offline hook was lost", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { reconnectWindowSeconds: 30 });
    await moveLiveStream(stream.id, "connected");
    const session = await openSession(stream.id);

    const counts = await reconcile();

    expect(counts).toEqual({ disconnected: 1 });
    expect(await statusOf(stream.id)).toBe("disconnected");
    expect(await redis.get(liveEndedKey(session?.id ?? ""))).toBe("1");
  });

  it("ends a session once its reconnect window is over, and not before", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { reconnectWindowSeconds: 30 });
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "disconnected");

    await ageStatus(stream.id, 10);
    expect(await reconcile()).toEqual({ unchanged: 1 });
    expect(await statusOf(stream.id)).toBe("disconnected");

    await ageStatus(stream.id, 31);
    expect(await reconcile()).toEqual({ idle: 1 });
    expect(await statusOf(stream.id)).toBe("idle");
    expect((await sessionsOf(stream.id))[0]).toMatchObject({ endReason: "disconnected" });
  });

  it("times the reconnect window from the disconnect, not from a later edit of the stream (LIVE-21)", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { reconnectWindowSeconds: 30 });
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "disconnected");
    await ageStatus(stream.id, 31);

    // Renaming the stream bumps updated_at, not the time the window counts from.
    await db.update(liveStreams).set({ name: "Renamed while away" }).where(eq(liveStreams.id, stream.id));

    expect(await reconcile()).toEqual({ idle: 1 });
    expect(await statusOf(stream.id)).toBe("idle");
  });

  it("disconnects an unexpected publisher once it has been online past the grace period", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    // Online, but the stream is idle: the online hook was lost (or the session was ended through the API).
    mediaMtx.publish(stream.id, new Date(NOW.getTime() - ONLINE_GRACE_MS + 1000));

    expect(await reconcile(NOW)).toEqual({ unchanged: 1 });
    expect(mediaMtx.kicked).toEqual([]);

    const later = new Date(NOW.getTime() + 1000);
    expect(await reconcile(later)).toEqual({ kicked: 1 });
    expect(await statusOf(stream.id)).toBe("idle");
    expect(await sessionsOf(stream.id)).toHaveLength(0);
  });

  it("disconnects the encoder of a stream disabled while live, at once", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    mediaMtx.publish(stream.id, NOW);
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "disabled", { endReason: "disabled" });

    expect(await reconcile(NOW)).toEqual({ kicked: 1 });
    expect(mediaMtx.paths.size).toBe(0);
  });

  it("re-queues the job of a live session that lost it", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    await liveQueue.obliterate({ force: true });

    expect(await reconcile()).toEqual({ unchanged: 1 });
    expect(await liveQueue.getJob(liveJobId((await openSession(stream.id))?.id ?? "", 1))).toBeDefined();
  });

  it("changes nothing while MediaMTX is unreachable", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    await moveLiveStream(stream.id, "connected");
    mediaMtx.down = true;

    await reconcileLiveOnce();

    expect(await statusOf(stream.id)).toBe("connected");
  });

  it("runs from the cron only while live is on", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { reconnectWindowSeconds: 0 });
    await moveLiveStream(stream.id, "connected");

    liveSettings.enabled = false;
    await reconcileLiveOnce();
    expect(await statusOf(stream.id)).toBe("connected");

    liveSettings.enabled = true;
    await reconcileLiveOnce();
    expect(await statusOf(stream.id)).toBe("idle");
  });
});

describe("reconciliation racing the ingest hooks", () => {
  it("leaves a stream alone when its encoder came back after the pass read MediaMTX", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { reconnectWindowSeconds: 30 });
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "disconnected");
    await ageStatus(stream.id, 31);
    // The pass reads MediaMTX (no publisher); then the encoder reconnects and its hook runs.
    mediaMtx.afterNextList = async () => {
      mediaMtx.publish(stream.id, new Date());
      expect((await event(`live/${stream.id}`, "online")).data).toEqual({ outcome: "connected" });
    };

    await reconcile();

    expect(await statusOf(stream.id)).toBe("connected");
    const sessions = await sessionsOf(stream.id);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ endedAt: null, connections: 2 });
    expect(mediaMtx.kicked).toEqual([]);
  });
});

describe("reconciliation racing the ingest hooks, after the pass's second reading", () => {
  it("does not end a session the encoder resumed while the pass moved it", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { reconnectWindowSeconds: 30 });
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "disconnected");
    await ageStatus(stream.id, 31);
    // The pass reads the stream and its path again; the encoder reconnects right after that reading.
    mediaMtx.afterNextGetPath = async () => {
      mediaMtx.publish(stream.id, new Date());
      expect((await event(`live/${stream.id}`, "online")).data).toEqual({ outcome: "connected" });
    };

    expect(await reconcile()).toEqual({ unchanged: 1 });

    expect(await statusOf(stream.id)).toBe("connected");
    expect(await sessionsOf(stream.id)).toHaveLength(1);
    expect((await openSession(stream.id))?.connections).toBe(2);
  });
});

describe("the end of a session reaches the live worker", () => {
  it("when the stream is disabled through the API while live", async () => {
    const session = await createSession({ role: "admin" });
    const { stream } = await streamWithKey(session.orgId);
    await moveLiveStream(stream.id, "connected");
    const live = await openSession(stream.id);

    const { status } = await api.v1["live-streams"]({ id: stream.id }).disable.post(undefined, {
      headers: session.headers,
    });

    expect(status).toBe(200);
    expect(await redis.get(liveEndedKey(live?.id ?? ""))).toBe("1");
    await expect.poll(() => endedMessages).toContain(live?.id);
  });

  it("when the stream is deleted while live", async () => {
    const session = await createSession({ role: "admin" });
    const { stream } = await streamWithKey(session.orgId);
    await moveLiveStream(stream.id, "connected");
    const live = await openSession(stream.id);

    const { status } = await api.v1["live-streams"]({ id: stream.id }).delete(undefined, {
      headers: session.headers,
    });

    expect(status).toBe(200);
    expect(await redis.get(liveEndedKey(live?.id ?? ""))).toBe("1");
  });
});

describe("ingest settings in live stream responses", () => {
  it("show the servers on every stream, and the ready-made publish settings only with the key", async () => {
    const session = await createSession({ role: "admin" });
    const liveApi = api.v1["live-streams"];

    const created = await liveApi.post({ name: "Ingest settings" }, { headers: session.headers });
    expect(created.status).toBe(200);
    const stream = created.data;
    if (!stream) throw new Error("create failed");
    // Defaults: the API's host (http://localhost:4001 in tests) on the standard ports.
    expect(stream.ingest).toEqual({
      // A single-server install: its one ingest server.
      serverId: "default",
      rtmpUrl: "rtmp://localhost:1935/live",
      rtmpsUrl: null,
      srtUrl: "srt://localhost:8890",
    });
    expect(stream.publish).toEqual({
      obsStreamKey: `${stream.id}?pass=${stream.streamKey}`,
      rtmpPublishUrl: `rtmp://localhost:1935/live/${stream.id}?pass=${stream.streamKey}`,
      rtmpsPublishUrl: null,
      srtPublishUrl: `srt://localhost:8890?streamid=publish:live/${stream.id}::${stream.streamKey}`,
    });

    const fetched = await liveApi({ id: stream.id }).get({ headers: session.headers });
    expect(fetched.data?.ingest).toEqual(stream.ingest);
    expect(Object.keys(fetched.data ?? {})).not.toContain("publish");
    expect(JSON.stringify(fetched.data)).not.toContain(stream.streamKey);

    const reset = await liveApi({ id: stream.id })["reset-stream-key"].post(undefined, { headers: session.headers });
    expect(reset.data?.publish.obsStreamKey).toBe(`${stream.id}?pass=${reset.data?.streamKey ?? ""}`);
  });
});

describe("MediaMTX recording, per session", () => {
  it("records the path while a session with recording on is live, and stops once it ended", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { reconnectWindowSeconds: 0 });
    mediaMtx.publish(stream.id);

    await event(`live/${stream.id}`, "online");

    expect(mediaMtx.records(stream.id)).toBe(true);
    mediaMtx.stop(stream.id);
    await event(`live/${stream.id}`, "offline");
    expect(await statusOf(stream.id)).toBe("idle");
    // The cron's pass drops the configuration of a session that is over.
    await reconcile();
    expect(mediaMtx.records(stream.id)).toBe(false);
  });

  it("never records a session with recording off, and drops a configuration left from before", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { recordingEnabled: false });
    await mediaMtx.startRecording(`live/${stream.id}`);
    mediaMtx.publish(stream.id);

    await event(`live/${stream.id}`, "online");

    expect(await openSession(stream.id)).toMatchObject({ recordingEnabled: false });
    expect(mediaMtx.records(stream.id)).toBe(false);
  });

  it("follows the session's setting on a reconnect within the window, not the stream's newer one", async () => {
    const { stream } = await streamWithKey(await createOrganization(), { reconnectWindowSeconds: 60 });
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    mediaMtx.stop(stream.id);
    await event(`live/${stream.id}`, "offline");
    // Turned off while the session runs: it applies from the next session.
    await db.update(liveStreams).set({ recordingEnabled: false }).where(eq(liveStreams.id, stream.id));
    // A pass while the encoder is away keeps the open session's recording.
    await reconcile(new Date());
    expect(mediaMtx.records(stream.id)).toBe(true);

    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");

    expect(await sessionsOf(stream.id)).toHaveLength(1);
    expect(mediaMtx.records(stream.id)).toBe(true);
  });

  it("drops the recording of a deleted stream", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    mediaMtx.stop(stream.id);
    await db.delete(liveStreams).where(eq(liveStreams.id, stream.id));

    await reconcile();

    expect(mediaMtx.records(stream.id)).toBe(false);
  });

  it("still connects the stream when MediaMTX cannot turn recording on; the next pass does", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    mediaMtx.publish(stream.id);
    mediaMtx.refuseRecording = true;

    const { data } = await event(`live/${stream.id}`, "online");

    expect(data).toEqual({ outcome: "connected" });
    expect(mediaMtx.records(stream.id)).toBe(false);
    mediaMtx.refuseRecording = false;
    await reconcile();
    expect(mediaMtx.records(stream.id)).toBe(true);
  });
});

/** A live worker's report of its session slots, as `workers/live/src/capacity.ts` writes it. */
async function reportCapacity(workerId: string, slots: number, busy: number): Promise<void> {
  const report = { slots, busy, reportedAt: new Date().toISOString() };
  await redis.set(liveCapacityKey(workerId), JSON.stringify(report), "EX", 30);
}

describe("live worker capacity (LIVE-02)", () => {
  afterEach(async () => {
    await redis.del(liveCapacityKey("worker-a"), liveCapacityKey("worker-b"));
  });

  it("refuses a new session while every live worker is full, and says why", async () => {
    const { stream, streamKey } = await streamWithKey(await createOrganization());
    await reportCapacity("worker-a", 2, 2);
    await reportCapacity("worker-b", 1, 1);

    const { status, error } = await auth({ action: "publish", path: `live/${stream.id}`, password: streamKey });

    expect(status).toBe(403);
    expect(error?.value).toEqual({ error: "No live worker is free to process the stream" });
  });

  it("lets a new session in while a worker has a free slot, or while no worker has reported", async () => {
    const { stream, streamKey } = await streamWithKey(await createOrganization());

    expect((await auth({ action: "publish", path: `live/${stream.id}`, password: streamKey })).status).toBe(200);

    await reportCapacity("worker-a", 2, 2);
    await reportCapacity("worker-b", 2, 1);
    expect((await auth({ action: "publish", path: `live/${stream.id}`, password: streamKey })).status).toBe(200);
  });

  it("lets an encoder back in during the reconnect window even when every worker is full", async () => {
    const { stream, streamKey } = await streamWithKey(await createOrganization(), { status: "disconnected" });
    await reportCapacity("worker-a", 1, 1);

    expect((await auth({ action: "publish", path: `live/${stream.id}`, password: streamKey })).status).toBe(200);
  });

  it("ends a session no live worker started in time: reason error, a webhook, the encoder disconnected", async () => {
    const orgId = await createOrganization();
    const endpoint = await subscribeToEverything(orgId);
    const { stream } = await streamWithKey(orgId);
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    const session = await openSession(stream.id);
    // No worker takes the job: the stream stays `connected`.

    expect(await reconcile(new Date(Date.now() + 30_000))).toEqual({ unchanged: 1 });
    expect(await statusOf(stream.id)).toBe("connected");

    await reconcile(new Date(Date.now() + 10 * 60_000));

    expect(await statusOf(stream.id)).toBe("idle");
    expect((await sessionsOf(stream.id))[0]).toMatchObject({
      endReason: "error",
      endMessage: "No live worker started the stream in time",
    });
    expect(mediaMtx.kicked).toHaveLength(1);
    expect(await liveQueue.getJob(liveJobId(session?.id ?? "", 1))).toBeUndefined();
    expect((await eventsSentTo(endpoint)).map((e) => e.type)).toEqual([
      "live_stream.connected",
      // Recording is on: the session's recording becomes a video, created as the session closes.
      "video.created",
      "live_session.ended",
      "live_stream.idle",
    ]);
  });
});

describe("complete ends the encoder's connection (LIVE-25)", () => {
  it("kicks the encoder and refuses its automatic reconnect for a short while", async () => {
    const session = await createSession();
    const { stream, streamKey } = await streamWithKey(session.orgId);
    const source = mediaMtx.publish(stream.id);
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "active");

    const { status } = await api.v1["live-streams"]({ id: stream.id }).complete.post(undefined, {
      headers: session.headers,
    });

    expect(status).toBe(200);
    expect(await statusOf(stream.id)).toBe("idle");
    expect(mediaMtx.kicked).toEqual([source]);

    const retry = await auth({ action: "publish", path: `live/${stream.id}`, password: streamKey });
    expect(retry.status).toBe(403);
    expect(retry.error?.value).toEqual({ error: "The live stream was just ended; reconnect in a moment" });

    await redis.del(`live:completed:${stream.id}`);
    expect((await auth({ action: "publish", path: `live/${stream.id}`, password: streamKey })).status).toBe(200);
  });
});

describe("maximum session length (LIVE-08)", () => {
  it("ends a session past LIVE_MAX_SESSION_SECONDS and disconnects the encoder, whose reconnect starts the next", async () => {
    const { stream } = await streamWithKey(await createOrganization());
    const source = mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    await moveLiveStream(stream.id, "active");
    const session = await openSession(stream.id);
    const longAgo = new Date(Date.now() - (liveSettings.maxSessionSeconds + 60) * 1000);
    await db
      .update(liveSessions)
      .set({ startedAt: longAgo })
      .where(eq(liveSessions.id, session?.id ?? ""));

    await reconcile();

    expect(await statusOf(stream.id)).toBe("idle");
    expect((await sessionsOf(stream.id))[0]).toMatchObject({
      endReason: "completed",
      endMessage: "The session reached its maximum length; the next one starts when the encoder reconnects",
    });
    expect(mediaMtx.kicked).toEqual([source]);

    // No cooldown, unlike `complete`: the encoder comes straight back as a new session.
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    expect(await sessionsOf(stream.id)).toHaveLength(2);
  });

  it("leaves sessions alone with LIVE_MAX_SESSION_SECONDS=0", async () => {
    const max = liveSettings.maxSessionSeconds;
    liveSettings.maxSessionSeconds = 0;
    onTestFinished(() => {
      liveSettings.maxSessionSeconds = max;
    });
    const { stream } = await streamWithKey(await createOrganization());
    mediaMtx.publish(stream.id);
    await event(`live/${stream.id}`, "online");
    await moveLiveStream(stream.id, "active");
    await db
      .update(liveSessions)
      .set({ startedAt: new Date(Date.now() - 30 * 24 * 3600 * 1000) })
      .where(eq(liveSessions.liveStreamId, stream.id));

    await reconcile();

    expect(await statusOf(stream.id)).toBe("active");
  });
});
