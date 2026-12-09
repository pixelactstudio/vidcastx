import type { LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";
import type { LiveJobData } from "@vidcastx/queue/types";

import { and, eq, inArray, isNull, or } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import type { IngestPath, MediaMtxClient } from "./mediamtx";
import { aiCapabilities, aiConfig } from "../ai/config";
import { tryCatch } from "../utils/try-catch";
import { liveStreamIdFromPath, livePath } from "./ingest";
import { moveLiveStream } from "./lifecycle";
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
  updatedAt: liveStreams.updatedAt,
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
  updatedAt: Date;
}

/** What syncing one stream did. */
export type SyncOutcome = "connected" | "disconnected" | "idle" | "kicked" | "unchanged";

interface OpenSession {
  id: string;
  connections: number;
  recordingEnabled: boolean;
}

async function openSession(liveStreamId: string): Promise<OpenSession | null> {
  const [session] = await db
    .select({
      id: liveSessions.id,
      connections: liveSessions.connections,
      recordingEnabled: liveSessions.recordingEnabled,
    })
    .from(liveSessions)
    .where(and(eq(liveSessions.liveStreamId, liveStreamId), isNull(liveSessions.endedAt)));
  return session ?? null;
}

/**
 * The live worker's job for the session's current connection. Live captions
 * ride along when the stream has them on and speech-to-text is still
 * configured (it may have been removed since they were turned on).
 */
export function liveJobData(
  stream: SyncedStream,
  session: Pick<OpenSession, "id" | "connections">,
  transcription: boolean,
): LiveJobData {
  const data: LiveJobData = {
    streamId: stream.id,
    sessionId: session.id,
    connection: session.connections,
    orgId: stream.orgId,
    mode: stream.mode,
    dvrWindowSeconds: stream.dvrWindowSeconds,
  };
  if (stream.liveCaptions && transcription) data.captions = { language: stream.liveCaptionsLanguage };
  return data;
}

/** Queue the job of the session's current connection. */
async function queueSession(stream: SyncedStream, session: OpenSession): Promise<void> {
  await ensureLiveJob(liveJobData(stream, session, aiCapabilities(aiConfig()).transcription));
}

/**
 * MediaMTX records the path exactly while its session records: on for a
 * session with `recordingEnabled`, off otherwise (a configuration left from an
 * earlier session is dropped). A failure is logged: the cron's next pass, which
 * runs this again for every live stream, retries.
 */
async function applyRecording(client: MediaMtxClient, liveStreamId: string, session: OpenSession): Promise<void> {
  const name = livePath(liveStreamId);
  const [, error] = await tryCatch(session.recordingEnabled ? client.startRecording(name) : client.stopRecording(name));
  if (error) console.error("[live] Could not set recording for %s in MediaMTX", name, error);
}

/**
 * The encoder publishes: the stream goes `connected` (opening or resuming its
 * session), the session's connection is queued, and MediaMTX records the path
 * when the session records.
 */
async function goOnline(client: MediaMtxClient, stream: SyncedStream): Promise<SyncOutcome> {
  if (stream.status === "connected" || stream.status === "active") {
    // A repeated event: only make sure the worker has the session and MediaMTX records it as it should.
    const session = await openSession(stream.id);
    if (session !== null) {
      await queueSession(stream, session);
      await applyRecording(client, stream.id, session);
    }
    return "unchanged";
  }
  const result = await moveLiveStream(stream.id, "connected");
  if (!result.ok) return "unchanged";
  const session = result.openedSession ?? result.resumedSession ?? (await openSession(stream.id));
  if (session === null) return "connected";
  // A reconnect within the window resumes the session (as its next connection): it is not ended any more.
  await clearLiveEnded(session.id);
  await queueSession(stream, session);
  await applyRecording(client, stream.id, session);
  return "connected";
}

function windowIsOver(stream: SyncedStream, now: Date): boolean {
  return now.getTime() - stream.updatedAt.getTime() >= stream.reconnectWindowSeconds * 1000;
}

/**
 * The encoder is gone: `disconnected` while the reconnect window runs (the
 * session stays open), `idle` when there is no window or it is over (the
 * session ends with the reason `disconnected`).
 */
async function goOffline(stream: SyncedStream, now: Date): Promise<SyncOutcome> {
  if (stream.status === "disconnected") {
    if (!windowIsOver(stream, now)) return "unchanged";
    const result = await moveLiveStream(stream.id, "idle", { endReason: "disconnected" });
    return result.ok ? "idle" : "unchanged";
  }
  if (stream.status !== "connected" && stream.status !== "active") return "unchanged";

  const to = stream.reconnectWindowSeconds > 0 ? "disconnected" : "idle";
  const sessionId = (await openSession(stream.id))?.id ?? null;
  const result = await moveLiveStream(stream.id, to, { endReason: "disconnected" });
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
    console.error(`[live] Could not disconnect the publisher of ${path.name}`, error);
    return "unchanged";
  }
  console.warn(`[live] Disconnected an unexpected publisher from ${path.name}`);
  return "kicked";
}

async function loadStream(liveStreamId: string): Promise<SyncedStream | null> {
  const [stream] = await db.select(STREAM_COLUMNS).from(liveStreams).where(eq(liveStreams.id, liveStreamId));
  return stream ?? null;
}

/**
 * Bring one stream in line with its MediaMTX path (a hook call). Throws a
 * `MediaMtxError` when MediaMTX cannot be asked.
 */
export async function syncLiveStream(
  liveStreamId: string,
  client: MediaMtxClient,
  now: Date = new Date(),
): Promise<SyncOutcome> {
  const path = await client.getPath(livePath(liveStreamId));
  const stream = await loadStream(liveStreamId);
  const online = path?.online === true;
  // A deleted or disabled stream has no business publishing (its key check would refuse it now).
  if (path && online && (!stream || stream.status === "disabled")) return kick(client, path);
  if (!stream) return "unchanged";
  return online ? goOnline(client, stream) : goOffline(stream, now);
}

function onlineLongEnough(path: IngestPath, now: Date): boolean {
  return path.onlineSince === null || now.getTime() - path.onlineSince.getTime() >= ONLINE_GRACE_MS;
}

/** Decide one online path of the cron's pass. */
async function reconcileOnlinePath(
  client: MediaMtxClient,
  path: IngestPath,
  stream: SyncedStream | undefined,
  now: Date,
): Promise<SyncOutcome> {
  if (!stream || stream.status === "disabled") return kick(client, path);
  if (stream.status === "connected" || stream.status === "active") return goOnline(client, stream);
  // Idle or disconnected while publishing: the `online` hook was lost, or the session was ended through the API.
  return onlineLongEnough(path, now) ? kick(client, path) : "unchanged";
}

/**
 * One reconciliation pass over every live stream MediaMTX or the database
 * thinks is live. Throws a `MediaMtxError` (and changes nothing) when
 * MediaMTX cannot be read, so an unreachable MediaMTX never ends sessions.
 */
export async function reconcileLiveStreams(
  client: MediaMtxClient,
  now: Date = new Date(),
): Promise<Partial<Record<SyncOutcome, number>>> {
  const online = new Map<string, IngestPath>();
  for (const path of await client.listPaths()) {
    const liveStreamId = liveStreamIdFromPath(path.name);
    if (liveStreamId !== null && path.online) online.set(liveStreamId, path);
  }

  const onlineIds = [...online.keys()];
  const streams = await db
    .select(STREAM_COLUMNS)
    .from(liveStreams)
    .where(
      onlineIds.length > 0
        ? or(inArray(liveStreams.id, onlineIds), inArray(liveStreams.status, [...LIVE_STATUSES]))
        : inArray(liveStreams.status, [...LIVE_STATUSES]),
    );
  const byId = new Map(streams.map((stream) => [stream.id, stream]));

  const counts: Partial<Record<SyncOutcome, number>> = {};
  const count = (outcome: SyncOutcome) => {
    counts[outcome] = (counts[outcome] ?? 0) + 1;
  };
  for (const [liveStreamId, path] of online) {
    count(await reconcileOnlinePath(client, path, byId.get(liveStreamId), now));
  }
  for (const stream of streams) {
    if (!online.has(stream.id)) count(await goOffline(stream, now));
  }
  await dropStaleRecordings(client);
  return counts;
}

/** The streams among `liveStreamIds` whose open session records: their paths keep recording. */
async function recordingStreamIds(liveStreamIds: string[]): Promise<Set<string>> {
  if (liveStreamIds.length === 0) return new Set();
  const rows = await db
    .select({ id: liveSessions.liveStreamId })
    .from(liveSessions)
    .where(
      and(
        inArray(liveSessions.liveStreamId, liveStreamIds),
        isNull(liveSessions.endedAt),
        eq(liveSessions.recordingEnabled, true),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

/**
 * Drop MediaMTX's recording configurations of streams whose session ended (or
 * was deleted with its stream) or does not record. A failure is logged; the
 * next pass tries again.
 */
async function dropStaleRecordings(client: MediaMtxClient): Promise<void> {
  const [names, listError] = await tryCatch(client.listRecordingPaths());
  if (listError) {
    console.error("[live] Could not list MediaMTX's recording paths", listError);
    return;
  }
  const byStream = new Map<string, string>();
  for (const name of names) {
    const liveStreamId = liveStreamIdFromPath(name);
    if (liveStreamId !== null) byStream.set(liveStreamId, name);
  }
  const keep = await recordingStreamIds([...byStream.keys()]);
  for (const [liveStreamId, name] of byStream) {
    if (keep.has(liveStreamId)) continue;
    const [, error] = await tryCatch(client.stopRecording(name));
    if (error) console.error("[live] Could not stop recording %s in MediaMTX", name, error);
  }
}
