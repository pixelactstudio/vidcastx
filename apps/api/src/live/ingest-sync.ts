import type { LiveStreamLatency, LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";
import type { LiveJobData, LiveJobIngest } from "@vidcastx/queue/types";

import { and, eq, inArray, isNull, or } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { liveQueue } from "@vidcastx/queue";
import { liveJobId } from "@vidcastx/queue/types";

import type { IngestServer } from "./ingest-servers";
import type { IngestPath, MediaMtxClient } from "./mediamtx";
import { aiCapabilities, aiConfig } from "../ai/config";
import { tryCatch } from "../utils/try-catch";
import { liveStreamIdFromPath, livePath } from "./ingest";
import { moveLiveStream } from "./lifecycle";
import { ingestProtocol, MediaMtxError, mediaMtxFor } from "./mediamtx";
import {
  findIngestServer,
  ingestServerDownSince,
  ingestServerOf,
  markIngestServerDown,
  markIngestServerUp,
} from "./placement";
import { liveSettings } from "./settings";
import { clearLiveEnded, ensureLiveJob, signalLiveEndedBestEffort } from "./signals";
import { LIVE_STATUSES } from "./transitions";

/**
 * Keeps live streams in step with MediaMTX.
 *
 * MediaMTX's `runOnOnline`/`runOnOffline` hooks call `POST /internal/live/events`,
 * which runs `syncLiveStream`: it reads the path's real state from MediaMTX's
 * control API (so a forged call can only make the API look) and moves the
 * stream with `moveLiveStream`. A reconciliation cron runs `reconcileLiveStreams`
 * every few seconds to repair what a lost hook call left behind.
 *
 * With several ingest servers, each stream belongs to one (`placement.ts`):
 * its state is read from that server, and a publisher of the stream on any
 * other server is disconnected.
 *
 * The cron never brings a stream online itself: a publisher it does not expect
 * (a lost `online` hook, or a session ended through the API while the encoder
 * kept sending) is disconnected, and the encoder's reconnect goes through the
 * key check and the hook again.
 */

/** How long a publisher may be online before the cron treats a missing `online` hook as lost. */
export const ONLINE_GRACE_MS = 10_000;

const STREAM_COLUMNS = {
  id: liveStreams.id,
  orgId: liveStreams.orgId,
  status: liveStreams.status,
  mode: liveStreams.mode,
  reconnectWindowSeconds: liveStreams.reconnectWindowSeconds,
  liveCaptions: liveStreams.liveCaptions,
  liveCaptionsLanguage: liveStreams.liveCaptionsLanguage,
  dvrWindowSeconds: liveStreams.dvrWindowSeconds,
  statusChangedAt: liveStreams.statusChangedAt,
  ingestServerId: liveStreams.ingestServerId,
};

interface SyncedStream {
  id: string;
  orgId: string;
  status: LiveStreamStatus;
  mode: "standard" | "passthrough";
  reconnectWindowSeconds: number;
  liveCaptions: boolean;
  liveCaptionsLanguage: string;
  dvrWindowSeconds: number;
  statusChangedAt: Date;
  ingestServerId: string | null;
}

/** What syncing one stream did. */
export type SyncOutcome = "connected" | "disconnected" | "idle" | "kicked" | "unchanged";

interface OpenSession {
  id: string;
  connections: number;
  recordingEnabled: boolean;
  /** The latency the session opened with: its jobs run at it. */
  latency: LiveStreamLatency;
  startedAt: Date;
}

async function openSession(liveStreamId: string): Promise<OpenSession | null> {
  const [session] = await db
    .select({
      id: liveSessions.id,
      connections: liveSessions.connections,
      recordingEnabled: liveSessions.recordingEnabled,
      latency: liveSessions.latency,
      startedAt: liveSessions.startedAt,
    })
    .from(liveSessions)
    .where(and(eq(liveSessions.liveStreamId, liveStreamId), isNull(liveSessions.endedAt)));
  return session ?? null;
}

/** What the live worker needs to pull the stream from its ingest server. */
function ingestOfJob(server: IngestServer): LiveJobIngest {
  // The implicit default server leaves the host to the worker's own MEDIAMTX_HOST.
  return server.rtsp === null
    ? { serverId: server.id }
    : { serverId: server.id, host: server.rtsp.host, rtspPort: server.rtsp.port, hlsPort: server.hls.port };
}

/**
 * The live worker's job for the session's current connection, with the ingest
 * server the worker pulls it from, at the latency the session opened with.
 * Live captions ride along when the stream has them on, speech-to-text is
 * still configured (it may have been removed since they were turned on) and
 * the session runs at standard latency (captions are cut from the worker's
 * own segments, which a low-latency session does not write).
 */
export function liveJobData(
  stream: SyncedStream,
  server: IngestServer,
  session: Pick<OpenSession, "id" | "connections" | "latency">,
  transcription: boolean,
): LiveJobData {
  const data: LiveJobData = {
    streamId: stream.id,
    sessionId: session.id,
    connection: session.connections,
    orgId: stream.orgId,
    mode: stream.mode,
    latency: session.latency,
    ingest: ingestOfJob(server),
    dvrWindowSeconds: stream.dvrWindowSeconds,
  };
  if (stream.liveCaptions && transcription && session.latency !== "low")
    data.captions = { language: stream.liveCaptionsLanguage };
  return data;
}

/** Queue the job of the session's current connection, with the protocol the encoder publishes over. */
async function queueSession(
  stream: SyncedStream,
  server: IngestServer,
  session: OpenSession,
  path: IngestPath,
): Promise<void> {
  const data = liveJobData(stream, server, session, aiCapabilities(aiConfig()).transcription);
  const protocol = ingestProtocol(path.source);
  await ensureLiveJob(protocol === undefined ? data : { ...data, protocol });
}

/**
 * MediaMTX on the stream's ingest server records the path exactly while its
 * session records: on for a session with `recordingEnabled`, off otherwise (a
 * configuration left from an earlier session is dropped). A failure is logged:
 * the cron's next pass, which runs this again for every live stream, retries.
 */
async function applyRecording(server: IngestServer, liveStreamId: string, session: OpenSession): Promise<void> {
  const client = mediaMtxFor(server);
  const name = livePath(liveStreamId);
  const [, error] = await tryCatch(session.recordingEnabled ? client.startRecording(name) : client.stopRecording(name));
  if (error) console.error("[live] Could not set recording for %s in MediaMTX %s", name, server.id, error);
}

/**
 * The encoder publishes: the stream goes `connected` (opening or resuming its
 * session), the session's connection is queued, and MediaMTX records the path
 * when the session records.
 */
async function goOnline(stream: SyncedStream, server: IngestServer, path: IngestPath, now: Date): Promise<SyncOutcome> {
  if (stream.status === "connected" && startTimedOut(stream, now)) return giveUpStart(stream, server, path);
  if (stream.status === "connected" || stream.status === "active") {
    // A repeated event: only make sure the worker has the session and MediaMTX records it as it should.
    const session = await openSession(stream.id);
    if (session !== null && sessionTooLong(session, now)) return rollOver(stream, server, path);
    if (session !== null) {
      await queueSession(stream, server, session, path);
      await applyRecording(server, stream.id, session);
    }
    return "unchanged";
  }
  const result = await moveLiveStream(stream.id, "connected", { expected: seen(stream) });
  if (!result.ok) return "unchanged";
  const session = result.openedSession ?? result.resumedSession ?? (await openSession(stream.id));
  if (session === null) return "connected";
  // A reconnect within the window resumes the session (as its next connection): it is not ended any more.
  await clearLiveEnded(session.id);
  await queueSession(stream, server, session, path);
  await applyRecording(server, stream.id, session);
  return "connected";
}

/** The message a session ended by the start timeout carries (`endMessage`). */
export const START_TIMEOUT_MESSAGE = "No live worker started the stream in time";

/** Whether the stream has been `connected` (published, but no worker output) longer than the start timeout. */
function startTimedOut(stream: SyncedStream, now: Date): boolean {
  return now.getTime() - stream.statusChangedAt.getTime() >= liveSettings.startTimeoutSeconds * 1000;
}

/** Remove the connection's job if it is still waiting for a worker: no worker should pick it up now. */
async function dropWaitingJob(session: OpenSession): Promise<void> {
  const job = await liveQueue.getJob(liveJobId(session.id, session.connections));
  if (!job) return;
  const state = await job.getState();
  if (state === "waiting" || state === "delayed" || state === "prioritized") await job.remove();
}

/**
 * No live worker took the session within `LIVE_START_TIMEOUT_SECONDS` (all
 * busy, or none running): end it with the reason `error` and a message that
 * says why, so the webhooks and the API tell the customer, and disconnect the
 * encoder instead of leaving it publishing to a stream nobody can watch (LIVE-02).
 */
async function giveUpStart(stream: SyncedStream, server: IngestServer, path: IngestPath): Promise<SyncOutcome> {
  const session = await openSession(stream.id);
  const result = await moveLiveStream(stream.id, "idle", {
    endReason: "error",
    endMessage: START_TIMEOUT_MESSAGE,
    expected: seen(stream),
  });
  if (!result.ok) return "unchanged";
  console.error(
    "[live] No live worker started %s within %ss: the session ended",
    stream.id,
    String(liveSettings.startTimeoutSeconds),
  );
  if (session !== null) {
    const [, error] = await tryCatch(dropWaitingJob(session));
    if (error) console.error("[live] Could not remove the waiting job of session %s", session.id, error);
  }
  await kick(mediaMtxFor(server), path);
  return "idle";
}

/** The message a session ended by `LIVE_MAX_SESSION_SECONDS` carries (`endMessage`). */
export const MAX_SESSION_MESSAGE =
  "The session reached its maximum length; the next one starts when the encoder reconnects";

function sessionTooLong(session: OpenSession, now: Date): boolean {
  const max = liveSettings.maxSessionSeconds;
  return max > 0 && now.getTime() - session.startedAt.getTime() >= max * 1000;
}

/**
 * The session reached `LIVE_MAX_SESSION_SECONDS` (LIVE-08): end it (reason `completed`), so its
 * recording becomes a video, and disconnect the encoder, whose reconnect opens the next session. A
 * 24/7 stream thus gets a recording every 12 hours by default, before MediaMTX deletes week-old files.
 */
async function rollOver(stream: SyncedStream, server: IngestServer, path: IngestPath): Promise<SyncOutcome> {
  const result = await moveLiveStream(stream.id, "idle", {
    endReason: "completed",
    endMessage: MAX_SESSION_MESSAGE,
    expected: seen(stream),
  });
  if (!result.ok) return "unchanged";
  console.warn("[live] The session of %s reached LIVE_MAX_SESSION_SECONDS: ended it", stream.id);
  await kick(mediaMtxFor(server), path);
  return "idle";
}

/** What a move expects of the stream: exactly the row the caller read (LIVE-01). */
function seen(stream: SyncedStream) {
  return { status: stream.status, statusChangedAt: stream.statusChangedAt };
}

/** The reconnect window counts from the move to `disconnected`, not from the row's last edit (LIVE-21). */
function windowIsOver(stream: SyncedStream, now: Date): boolean {
  return now.getTime() - stream.statusChangedAt.getTime() >= stream.reconnectWindowSeconds * 1000;
}

/**
 * The encoder is gone: `disconnected` while the reconnect window runs (the
 * session stays open), `idle` when there is no window or it is over (the
 * session ends with the reason `disconnected`).
 */
async function goOffline(stream: SyncedStream, now: Date): Promise<SyncOutcome> {
  if (stream.status === "disconnected") {
    if (!windowIsOver(stream, now)) return "unchanged";
    const result = await moveLiveStream(stream.id, "idle", { endReason: "disconnected", expected: seen(stream) });
    return result.ok ? "idle" : "unchanged";
  }
  if (stream.status !== "connected" && stream.status !== "active") return "unchanged";

  const to = stream.reconnectWindowSeconds > 0 ? "disconnected" : "idle";
  const sessionId = (await openSession(stream.id))?.id ?? null;
  const result = await moveLiveStream(stream.id, to, { endReason: "disconnected", expected: seen(stream) });
  if (!result.ok) return "unchanged";
  // Going idle closes the session, and `moveLiveStream` signals it; the window keeps it open, so signal here.
  if (to === "disconnected" && sessionId !== null) await signalLiveEndedBestEffort(sessionId);
  return to;
}

async function kick(client: MediaMtxClient, path: IngestPath): Promise<SyncOutcome> {
  if (path.source === null) return "unchanged";
  // One publisher that cannot be kicked must not stop the rest of a pass; the next pass tries again.
  const [, error] = await tryCatch(client.kick(path.source));
  if (error) {
    console.error("[live] Could not disconnect the publisher of %s", path.name, error);
    return "unchanged";
  }
  console.warn("[live] Disconnected an unexpected publisher from %s", path.name);
  return "kicked";
}

async function loadStream(liveStreamId: string): Promise<SyncedStream | null> {
  const [stream] = await db.select(STREAM_COLUMNS).from(liveStreams).where(eq(liveStreams.id, liveStreamId));
  return stream ?? null;
}

/** Disconnect the stream's publisher from `server` if it publishes there. */
async function kickFrom(server: IngestServer, liveStreamId: string): Promise<SyncOutcome> {
  const client = mediaMtxFor(server);
  const path = await client.getPath(livePath(liveStreamId));
  return path?.online === true ? kick(client, path) : "unchanged";
}

/**
 * Disconnect the stream's encoder from its ingest server now, when its session was ended through
 * the API (`complete`, `disable`), instead of waiting for the next reconciliation pass (LIVE-25).
 * A failure is logged: that pass still disconnects it.
 */
export async function disconnectPublisherBestEffort(liveStreamId: string): Promise<void> {
  const stream = await loadStream(liveStreamId);
  const server = ingestServerOf(stream ?? { ingestServerId: null });
  const [, error] = await tryCatch(kickFrom(server, liveStreamId));
  if (error) console.error("[live] Could not disconnect the encoder of %s", liveStreamId, error);
}

/**
 * Bring one stream in line with its MediaMTX path (a hook call). The stream's
 * own ingest server is the one asked; `reportingServerId` is the server whose
 * hook called, when it says. A hook from another server can only get a
 * publisher there disconnected (ingest refuses such a publish anyway).
 * Throws a `MediaMtxError` when MediaMTX cannot be asked.
 */
export async function syncLiveStream(
  liveStreamId: string,
  reportingServerId?: string,
  now: Date = new Date(),
): Promise<SyncOutcome> {
  const stream = await loadStream(liveStreamId);
  const reporting = reportingServerId === undefined ? null : findIngestServer(reportingServerId);
  const server = stream ? ingestServerOf(stream) : (reporting ?? ingestServerOf({ ingestServerId: null }));
  if (reporting && reporting.id !== server.id) return kickFrom(reporting, liveStreamId);

  const client = mediaMtxFor(server);
  const path = await client.getPath(livePath(liveStreamId));
  const online = path?.online === true;
  // A deleted or disabled stream has no business publishing (its key check would refuse it now).
  if (path && online && (!stream || stream.status === "disabled")) return kick(client, path);
  if (!stream) return "unchanged";
  return path && online ? goOnline(stream, server, path, now) : goOffline(stream, now);
}

function onlineLongEnough(path: IngestPath, now: Date): boolean {
  return path.onlineSince === null || now.getTime() - path.onlineSince.getTime() >= ONLINE_GRACE_MS;
}

/** A path online on one ingest server. */
interface OnlinePath {
  server: IngestServer;
  path: IngestPath;
}

/** Decide one online path of the cron's pass. */
async function reconcileOnlinePath(
  online: OnlinePath,
  stream: SyncedStream | undefined,
  now: Date,
): Promise<SyncOutcome> {
  const { server, path } = online;
  const client = mediaMtxFor(server);
  if (!stream || stream.status === "disabled") return kick(client, path);
  // Published on a server that is not the stream's: ingest refused it, or the stream moved.
  if (ingestServerOf(stream).id !== server.id) return kick(client, path);
  if (stream.status === "connected" || stream.status === "active") return goOnline(stream, server, path, now);
  // Idle or disconnected while publishing: the `online` hook was lost, or the session was ended through the API.
  if (!onlineLongEnough(path, now)) return "unchanged";
  // The pass's reading may be old: a hook may have brought the stream online since. Read it again.
  const fresh = await loadStream(stream.id);
  if (fresh && (fresh.status === "connected" || fresh.status === "active")) return "unchanged";
  return kick(client, path);
}

/**
 * The pass found no publisher for a live stream on its server: read the
 * stream and its path again before moving it offline. The pass's readings may
 * be seconds old (an encoder may have reconnected, and its hook run, since),
 * and the move itself is compare-and-set against the fresh row (LIVE-01).
 */
async function confirmOffline(liveStreamId: string, server: IngestServer, now: Date): Promise<SyncOutcome> {
  const stream = await loadStream(liveStreamId);
  if (!stream) return "unchanged";
  const [path, error] = await tryCatch(mediaMtxFor(server).getPath(livePath(liveStreamId)));
  if (error) {
    if (!(error instanceof MediaMtxError)) throw error;
    console.error("[live] Could not read %s from MediaMTX %s", livePath(liveStreamId), server.id, error);
    return "unchanged";
  }
  // Online now: the hook (or the next pass) takes it from here.
  if (path?.online === true) return "unchanged";
  return goOffline(stream, now);
}

/** The message a session ended because its ingest server stayed unreachable carries (`endMessage`). */
export const SERVER_LOST_MESSAGE = "The ingest server could not be reached";

/** A stream whose server is unreachable keeps its session for twice its reconnect window, at least this. */
const MIN_OUTAGE_MS = 120_000;

/** How long `stream` may wait for its unreachable server before its session ends. */
function outageLimitMs(stream: SyncedStream): number {
  return Math.max(MIN_OUTAGE_MS, 2 * stream.reconnectWindowSeconds * 1000);
}

/**
 * The stream's server has not answered for longer than the outage limit (LIVE-09): its encoder cannot
 * be seen, nobody can watch, and the session would otherwise stay open for ever. End it with the
 * reason `error`, so webhooks fire and the recording is queued; the stream may go live elsewhere.
 */
async function giveUpOnServer(stream: SyncedStream, downSince: Date, now: Date): Promise<SyncOutcome> {
  if (now.getTime() - downSince.getTime() < outageLimitMs(stream)) return "unchanged";
  const result = await moveLiveStream(stream.id, "idle", {
    endReason: "error",
    endMessage: SERVER_LOST_MESSAGE,
    expected: seen(stream),
  });
  if (!result.ok) return "unchanged";
  console.error(
    "[live] Ingest server %s unreachable since %s: ended the session of %s",
    ingestServerOf(stream).id,
    downSince.toISOString(),
    stream.id,
  );
  return "idle";
}

/** End the sessions of streams whose server stayed unreachable too long (LIVE-09). */
async function endStrandedSessions(
  streams: readonly SyncedStream[],
  unreachable: ReadonlySet<string>,
  now: Date,
  count: (outcome: SyncOutcome) => void,
): Promise<void> {
  for (const stream of streams) {
    const server = ingestServerOf(stream);
    if (!unreachable.has(server.id)) continue;
    const downSince = await ingestServerDownSince(server.id);
    if (downSince === null) continue;
    // Only an ended session counts: the others are left alone, as before.
    if ((await giveUpOnServer(stream, downSince, now)) === "idle") count("idle");
  }
}

/** The live streams the database thinks are live, and those online on a server. */
async function loadSyncedStreams(onlineIds: string[]): Promise<SyncedStream[]> {
  return db
    .select(STREAM_COLUMNS)
    .from(liveStreams)
    .where(
      onlineIds.length > 0
        ? or(inArray(liveStreams.id, onlineIds), inArray(liveStreams.status, [...LIVE_STATUSES]))
        : inArray(liveStreams.status, [...LIVE_STATUSES]),
    );
}

/** The online live paths of every reachable server, and the servers that could not be read. */
async function readAllServers(servers: readonly IngestServer[], now: Date) {
  const online: OnlinePath[] = [];
  const unreachable = new Set<string>();
  const listings = await Promise.all(
    servers.map(async (server) => ({ server, result: await tryCatch(mediaMtxFor(server).listPaths()) })),
  );
  for (const { server, result } of listings) {
    const [paths, error] = result;
    if (error) {
      if (!(error instanceof MediaMtxError)) throw error;
      unreachable.add(server.id);
      await markIngestServerDown(server.id, now);
      continue;
    }
    await markIngestServerUp(server.id);
    for (const path of paths) {
      if (path.online && liveStreamIdFromPath(path.name) !== null) online.push({ server, path });
    }
  }
  return { online, unreachable };
}

/** What one reconciliation pass did, and which ingest servers it could not reach. */
export interface ReconcileReport {
  counts: Partial<Record<SyncOutcome, number>>;
  unreachable: string[];
}

/**
 * One reconciliation pass over every ingest server and every live stream
 * MediaMTX or the database thinks is live. A server that cannot be read is
 * marked down for placement, and its streams are left as they are, so a short
 * MediaMTX outage never ends sessions; one that lasts longer than twice a
 * stream's reconnect window (at least 2 minutes) ends that stream's session
 * with the reason `error` (LIVE-09). Throws a `MediaMtxError` when no server
 * can be read, after ending those sessions.
 */
export async function reconcileLiveStreams(
  servers: readonly IngestServer[] = liveSettings.ingestServers,
  now: Date = new Date(),
): Promise<ReconcileReport> {
  const { online, unreachable } = await readAllServers(servers, now);
  const counts: Partial<Record<SyncOutcome, number>> = {};
  const count = (outcome: SyncOutcome) => {
    counts[outcome] = (counts[outcome] ?? 0) + 1;
  };

  const onlineIds = [...new Set(online.map(({ path }) => liveStreamIdFromPath(path.name) ?? ""))];
  const streams = await loadSyncedStreams(onlineIds);
  await endStrandedSessions(streams, unreachable, now, count);
  if (servers.length > 0 && unreachable.size === servers.length) {
    throw new MediaMtxError(`No ingest server could be reached (${[...unreachable].join(", ")})`);
  }
  const byId = new Map(streams.map((stream) => [stream.id, stream]));
  /** Streams online on their own server. */
  const onlineHome = new Set<string>();
  for (const entry of online) {
    const liveStreamId = liveStreamIdFromPath(entry.path.name) ?? "";
    const stream = byId.get(liveStreamId);
    if (stream && ingestServerOf(stream).id === entry.server.id) onlineHome.add(liveStreamId);
    count(await reconcileOnlinePath(entry, stream, now));
  }
  for (const stream of streams) {
    if (onlineHome.has(stream.id)) continue;
    // Its server could not be read: nothing is known about the encoder, so nothing changes.
    const server = ingestServerOf(stream);
    if (unreachable.has(server.id)) continue;
    count(await confirmOffline(stream.id, server, now));
  }

  // Recording configurations, on every server that answered.
  for (const server of servers) {
    if (!unreachable.has(server.id)) await dropStaleRecordings(server);
  }
  return { counts, unreachable: [...unreachable] };
}

/**
 * The streams among `liveStreamIds` whose open session records on `server`:
 * their paths keep recording there. A session opened before ingest servers
 * were recorded on sessions counts as recording on its stream's server.
 */
async function recordingStreamIds(server: IngestServer, liveStreamIds: string[]): Promise<Set<string>> {
  if (liveStreamIds.length === 0) return new Set();
  const rows = await db
    .select({
      id: liveSessions.liveStreamId,
      sessionServerId: liveSessions.ingestServerId,
      streamServerId: liveStreams.ingestServerId,
    })
    .from(liveSessions)
    .innerJoin(liveStreams, eq(liveStreams.id, liveSessions.liveStreamId))
    .where(
      and(
        inArray(liveSessions.liveStreamId, liveStreamIds),
        isNull(liveSessions.endedAt),
        eq(liveSessions.recordingEnabled, true),
      ),
    );
  const onServer = rows.filter(
    (row) => (row.sessionServerId ?? ingestServerOf({ ingestServerId: row.streamServerId }).id) === server.id,
  );
  return new Set(onServer.map((row) => row.id));
}

/**
 * Drop the recording configurations on `server` of streams whose session
 * ended (or was deleted with its stream), does not record, or records on
 * another server. A failure is logged; the next pass tries again.
 */
async function dropStaleRecordings(server: IngestServer): Promise<void> {
  const client = mediaMtxFor(server);
  const [names, listError] = await tryCatch(client.listRecordingPaths());
  if (listError) {
    console.error("[live] Could not list the recording paths of MediaMTX %s", server.id, listError);
    return;
  }
  const byStream = new Map<string, string>();
  for (const name of names) {
    const liveStreamId = liveStreamIdFromPath(name);
    if (liveStreamId !== null) byStream.set(liveStreamId, name);
  }
  const keep = await recordingStreamIds(server, [...byStream.keys()]);
  for (const [liveStreamId, name] of byStream) {
    if (keep.has(liveStreamId)) continue;
    const [, error] = await tryCatch(client.stopRecording(name));
    if (error) console.error("[live] Could not stop recording %s in MediaMTX %s", name, server.id, error);
  }
}
