import type { LiveSessionEndReason, LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";
import { tryCatch } from "@server/utils/try-catch";

import { and, eq, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import type { LiveStreamEventType } from "./events";
import { utcDay } from "../analytics/collect";
import { invalidatePlayable } from "../modules/v1/playback/cache";
import { addUsage, liveSecondsInMonth } from "../usage/meter";
import { emitLiveSessionEnded, emitLiveStreamEventWith } from "./events";
import { ingestServerOf } from "./placement";
import { attachRecordingVideo, queueRecordingBestEffort } from "./recording";
import { signalLiveEndedBestEffort } from "./signals";
import { SimulcastService } from "./simulcast";
import { canTransition, sessionEffect } from "./transitions";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type LiveSession = typeof liveSessions.$inferSelect;

/** The webhook each status sends when a stream enters it. */
const STATUS_EVENTS: Record<LiveStreamStatus, LiveStreamEventType> = {
  idle: "live_stream.idle",
  connected: "live_stream.connected",
  active: "live_stream.active",
  disconnected: "live_stream.disconnected",
  disabled: "live_stream.disabled",
};

export type MoveResult =
  | {
      ok: true;
      previous: LiveStreamStatus;
      playbackId: string;
      /** The stream as the move left it: what its webhooks carry, even if it moves again meanwhile (LIVE-22). */
      stream: typeof liveStreams.$inferSelect;
      openedSession: LiveSession | null;
      /** The open session the encoder came back to within the reconnect window, its `connections` counted up. */
      resumedSession: LiveSession | null;
      endedSession: LiveSession | null;
    }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "invalid_transition"; current: LiveStreamStatus }
  /** The stream (or its open session) is no longer what the caller saw: someone moved it in between. */
  | { ok: false; reason: "stale"; current: LiveStreamStatus };

/**
 * What the caller saw before asking for a move. The move happens only if the
 * locked row still matches, so a decision taken on an older reading (a
 * reconcile pass, a hook, a worker report) cannot undo a newer one.
 */
export interface MoveExpectation {
  /** The status the caller read. */
  status?: LiveStreamStatus;
  /**
   * The `status_changed_at` the caller read: any status move since then (even one that came back to
   * the same status) refuses the move. Edits of other fields do not.
   */
  statusChangedAt?: Date;
  /** The session the caller acts on: it must be the stream's open session. */
  sessionId?: string;
}

/** Whether the locked row (and its open session) still match what the caller saw. */
function matches(
  current: { status: LiveStreamStatus; statusChangedAt: Date },
  openSessionId: string | null,
  expected: MoveExpectation,
): boolean {
  if (expected.status !== undefined && expected.status !== current.status) return false;
  if (
    expected.statusChangedAt !== undefined &&
    expected.statusChangedAt.getTime() !== current.statusChangedAt.getTime()
  ) {
    return false;
  }
  return expected.sessionId === undefined || expected.sessionId === openSessionId;
}

async function openSessionIdOf(tx: Transaction, liveStreamId: string): Promise<string | null> {
  const [open] = await tx
    .select({ id: liveSessions.id })
    .from(liveSessions)
    .where(and(eq(liveSessions.liveStreamId, liveStreamId), isNull(liveSessions.endedAt)));
  return open?.id ?? null;
}

/** Count a reconnect on the stream's open session: the encoder came back within the window. */
async function resumeOpenSession(tx: Transaction, liveStreamId: string): Promise<LiveSession | null> {
  const [resumed] = await tx
    .update(liveSessions)
    .set({ connections: sql`${liveSessions.connections} + 1` })
    .where(and(eq(liveSessions.liveStreamId, liveStreamId), isNull(liveSessions.endedAt)))
    .returning();
  return resumed ?? null;
}

/** Close the stream's open session, if it has one. */
export async function closeOpenSession(
  tx: Transaction,
  liveStreamId: string,
  endReason: LiveSessionEndReason,
  endMessage: string | null = null,
): Promise<LiveSession | null> {
  const [ended] = await tx
    .update(liveSessions)
    .set({ endedAt: new Date(), endReason, endMessage })
    .where(and(eq(liveSessions.liveStreamId, liveStreamId), isNull(liveSessions.endedAt)))
    .returning();
  if (!ended?.endedAt) return null;
  // Kept in the day's usage, so deleting the stream does not give the quota back.
  await addUsage(tx, [
    {
      orgId: ended.orgId,
      day: utcDay(ended.endedAt),
      liveSeconds: liveSecondsInMonth(ended.startedAt, ended.endedAt),
    },
  ]);
  return ended;
}

/** How a move is made: see `moveLiveStream`. */
export interface MoveOptions {
  endReason?: LiveSessionEndReason;
  /** A short public explanation recorded on the session a move closes with `endReason` `error`. */
  endMessage?: string;
  orgId?: string;
  expected?: MoveExpectation;
}

async function applyMove(liveStreamId: string, to: LiveStreamStatus, options: MoveOptions): Promise<MoveResult> {
  const { orgId, expected = {} } = options;
  return db.transaction(async (tx) => {
    // Lock the row: concurrent ingest events and API calls apply one at a time, in order.
    const [current] = await tx
      .select({
        status: liveStreams.status,
        statusChangedAt: liveStreams.statusChangedAt,
        orgId: liveStreams.orgId,
        playbackId: liveStreams.playbackId,
        ingestServerId: liveStreams.ingestServerId,
        name: liveStreams.name,
        folderId: liveStreams.folderId,
        visibility: liveStreams.visibility,
        recordingVisibility: liveStreams.recordingVisibility,
        createdBy: liveStreams.createdBy,
        recordingEnabled: liveStreams.recordingEnabled,
        latency: liveStreams.latency,
      })
      .from(liveStreams)
      .where(and(eq(liveStreams.id, liveStreamId), orgId === undefined ? undefined : eq(liveStreams.orgId, orgId)))
      .for("update");
    if (!current) return { ok: false as const, reason: "not_found" as const };
    const openSessionId = expected.sessionId === undefined ? null : await openSessionIdOf(tx, liveStreamId);
    if (!matches(current, openSessionId, expected)) {
      return { ok: false as const, reason: "stale" as const, current: current.status };
    }
    if (!canTransition(current.status, to)) {
      return { ok: false as const, reason: "invalid_transition" as const, current: current.status };
    }

    // The reconnect window and the start timeout count from the status change, not from other edits.
    const [moved] = await tx
      .update(liveStreams)
      .set({ status: to, statusChangedAt: new Date() })
      .where(eq(liveStreams.id, liveStreamId))
      .returning();
    if (!moved) return { ok: false as const, reason: "not_found" as const };

    const effect = sessionEffect(current.status, to);
    let openedSession: LiveSession | null = null;
    let endedSession: LiveSession | null = null;
    const resumedSession =
      current.status === "disconnected" && to === "connected" ? await resumeOpenSession(tx, liveStreamId) : null;
    if (effect === "open") {
      // Recording and latency apply from the session that opens next: each session keeps its own.
      // So does the ingest server: MediaMTX there records the session, next to the worker that saves it.
      const [opened] = await tx
        .insert(liveSessions)
        .values({
          liveStreamId,
          orgId: current.orgId,
          recordingEnabled: current.recordingEnabled,
          latency: current.latency,
          ingestServerId: ingestServerOf(current).id,
        })
        .returning();
      openedSession = opened ?? null;
    } else if (effect === "close") {
      const closed = await closeOpenSession(
        tx,
        liveStreamId,
        options.endReason ?? "disconnected",
        options.endMessage ?? null,
      );
      // The recording's video exists before `live_session.ended` goes out, so the event carries its ID.
      endedSession = closed ? await attachRecordingVideo(tx, closed, current) : null;
    }
    return {
      ok: true as const,
      previous: current.status,
      playbackId: current.playbackId,
      stream: moved,
      openedSession,
      resumedSession,
      endedSession,
    };
  });
}

/**
 * Move a live stream to `to`, opening or closing its session as the state
 * machine says (`transitions.ts`), then send the webhooks: `live_session.ended`
 * when a session closed, then the status event (`live_stream.<to>`).
 *
 * The single way to change a stream's status: the API's `disable`, `enable`
 * and `complete` use it, and so do ingest (L2) and the live worker (L3).
 * `endReason` is recorded when the move closes a session. Pass `orgId` to
 * scope the move to an organization (API routes); internal callers omit it.
 * Pass `expected` (what the caller read) to make the move compare-and-set:
 * it is refused as `stale` when the stream changed since.
 */
export async function moveLiveStream(
  liveStreamId: string,
  to: LiveStreamStatus,
  options: MoveOptions = {},
): Promise<MoveResult> {
  const result = await applyMove(liveStreamId, to, options);
  if (!result.ok) return result;

  // Viewers see the new status (and the playback URL appear or go) at once, not after the cache expires.
  await invalidatePlayable(result.playbackId);

  // The session's end first, then the status it left the stream in (as on delete: ended, then deleted).
  if (result.endedSession) {
    // The live worker stops producing output for a closed session (L3), then joins its recording (L7).
    await signalLiveEndedBestEffort(result.endedSession.id);
    await queueRecordingBestEffort(result.endedSession, { withVideo: true });
    await emitLiveSessionEnded(result.endedSession, result.stream);
    // Simulcast stops with the session; the targets show idle even if the worker could not say so.
    const [, error] = await tryCatch(SimulcastService.resetAfterSession(liveStreamId));
    if (error) console.error("[simulcast] Could not reset the targets of %s", liveStreamId, error);
  }
  await emitLiveStreamEventWith(STATUS_EVENTS[to], result.stream);
  return result;
}
