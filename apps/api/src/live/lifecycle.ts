import type { LiveSessionEndReason, LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";
import { tryCatch } from "@server/utils/try-catch";

import { and, eq, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import type { LiveStreamEventType } from "./events";
import { invalidatePlayable } from "../modules/v1/playback/cache";
import { emitLiveSessionEnded, emitLiveStreamEvent } from "./events";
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
      openedSession: LiveSession | null;
      /** The open session the encoder came back to within the reconnect window, its `connections` counted up. */
      resumedSession: LiveSession | null;
      endedSession: LiveSession | null;
    }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "invalid_transition"; current: LiveStreamStatus };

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
): Promise<LiveSession | null> {
  const [ended] = await tx
    .update(liveSessions)
    .set({ endedAt: new Date(), endReason })
    .where(and(eq(liveSessions.liveStreamId, liveStreamId), isNull(liveSessions.endedAt)))
    .returning();
  return ended ?? null;
}

async function applyMove(
  liveStreamId: string,
  to: LiveStreamStatus,
  endReason: LiveSessionEndReason,
  orgId: string | undefined,
): Promise<MoveResult> {
  return db.transaction(async (tx) => {
    // Lock the row: concurrent ingest events and API calls apply one at a time, in order.
    const [current] = await tx
      .select({
        status: liveStreams.status,
        orgId: liveStreams.orgId,
        playbackId: liveStreams.playbackId,
        ingestServerId: liveStreams.ingestServerId,
        name: liveStreams.name,
        folderId: liveStreams.folderId,
        visibility: liveStreams.visibility,
        createdBy: liveStreams.createdBy,
        recordingEnabled: liveStreams.recordingEnabled,
        latency: liveStreams.latency,
      })
      .from(liveStreams)
      .where(and(eq(liveStreams.id, liveStreamId), orgId === undefined ? undefined : eq(liveStreams.orgId, orgId)))
      .for("update");
    if (!current) return { ok: false as const, reason: "not_found" as const };
    if (!canTransition(current.status, to)) {
      return { ok: false as const, reason: "invalid_transition" as const, current: current.status };
    }

    await tx.update(liveStreams).set({ status: to }).where(eq(liveStreams.id, liveStreamId));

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
      const closed = await closeOpenSession(tx, liveStreamId, endReason);
      // The recording's video exists before `live_session.ended` goes out, so the event carries its ID.
      endedSession = closed ? await attachRecordingVideo(tx, closed, current) : null;
    }
    return {
      ok: true as const,
      previous: current.status,
      playbackId: current.playbackId,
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
 */
export async function moveLiveStream(
  liveStreamId: string,
  to: LiveStreamStatus,
  options: { endReason?: LiveSessionEndReason; orgId?: string } = {},
): Promise<MoveResult> {
  const result = await applyMove(liveStreamId, to, options.endReason ?? "disconnected", options.orgId);
  if (!result.ok) return result;

  // Viewers see the new status (and the playback URL appear or go) at once, not after the cache expires.
  await invalidatePlayable(result.playbackId);

  // The session's end first, then the status it left the stream in (as on delete: ended, then deleted).
  if (result.endedSession) {
    // The live worker stops producing output for a closed session (L3), then joins its recording (L7).
    await signalLiveEndedBestEffort(result.endedSession.id);
    await queueRecordingBestEffort(result.endedSession, { withVideo: true });
    const stream = await db.query.liveStreams.findFirst({ where: eq(liveStreams.id, liveStreamId) });
    if (stream) await emitLiveSessionEnded(result.endedSession, stream);
    // Simulcast stops with the session; the targets show idle even if the worker could not say so.
    const [, error] = await tryCatch(SimulcastService.resetAfterSession(liveStreamId));
    if (error) console.error("[simulcast] Could not reset the targets of %s", liveStreamId, error);
  }
  await emitLiveStreamEvent(STATUS_EVENTS[to], liveStreamId);
  return result;
}
