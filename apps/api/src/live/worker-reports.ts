import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions } from "@vidcastx/database/schema/live-stream-schema";

import { moveLiveStream } from "./lifecycle";

/** What the live worker's report did: `changed` is false when the stream was already where it asked. */
export type WorkerReportResult = { ok: true; changed: boolean } | { ok: false; code: 404 | 409; error: string };

const SESSION_NOT_FOUND = { ok: false as const, code: 404 as const, error: "Live session not found" };

async function findSession(sessionId: string) {
  return db.query.liveSessions.findFirst({ where: eq(liveSessions.id, sessionId) });
}

/**
 * The live worker has the session's first segments: the stream turns
 * `active`. Repeating it (the worker restarted FFmpeg) changes nothing. A
 * session that has ended, or a stream in a state that cannot go active, is a
 * conflict: the worker keeps going and the stream stays where it is.
 */
export async function markSessionActive(sessionId: string): Promise<WorkerReportResult> {
  const session = await findSession(sessionId);
  if (!session) return SESSION_NOT_FOUND;
  if (session.endedAt) return { ok: false, code: 409, error: "The live session has ended" };

  // Only while this session is still the open one: it may have ended since it was read.
  const moved = await moveLiveStream(session.liveStreamId, "active", { expected: { sessionId } });
  if (moved.ok) return { ok: true, changed: true };
  if (moved.reason === "not_found") return SESSION_NOT_FOUND;
  if (moved.reason === "stale") return { ok: false, code: 409, error: "The live session has ended" };
  if (moved.current === "active") return { ok: true, changed: false };
  return { ok: false, code: 409, error: `A ${moved.current} live stream cannot go active` };
}

/**
 * The live worker gave up on the session (FFmpeg kept failing): the session
 * ends with reason `error` and the stream goes back to `idle`. A session that
 * has already ended is left alone.
 */
export async function markSessionErrored(sessionId: string, reason: string): Promise<WorkerReportResult> {
  const session = await findSession(sessionId);
  if (!session) return SESSION_NOT_FOUND;
  if (session.endedAt) return { ok: true, changed: false };

  console.error(`[live] Session ${sessionId} of ${session.liveStreamId} failed in the live worker: ${reason}`);
  // A failure of this session never ends a newer one the stream has opened since.
  const moved = await moveLiveStream(session.liveStreamId, "idle", {
    endReason: "error",
    // Public: FFmpeg's own error (which may name internal hosts) stays in the log above.
    endMessage: "The live worker could not process the stream",
    expected: { sessionId },
  });
  if (moved.ok) return { ok: true, changed: true };
  if (moved.reason === "not_found") return SESSION_NOT_FOUND;
  return { ok: true, changed: false };
}
