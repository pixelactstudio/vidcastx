import type { liveSessions } from "@vidcastx/database/schema/live-stream-schema";
import { tryCatch } from "@server/utils/try-catch";
import { emitEvent } from "@server/webhooks/emit";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import { presentLiveSession, presentLiveStream } from "./presenter";

type LiveStream = typeof liveStreams.$inferSelect;
type LiveSession = typeof liveSessions.$inferSelect;

/** Live stream events carrying the stream's current public shape. */
export type LiveStreamEventType =
  | "live_stream.created"
  | "live_stream.updated"
  | "live_stream.connected"
  | "live_stream.active"
  | "live_stream.disconnected"
  | "live_stream.idle"
  | "live_stream.disabled";

/**
 * Webhook events are a side effect of a change that already happened, so a
 * failure to record them is logged rather than failing the caller's request.
 */
async function bestEffort(label: string, task: () => Promise<unknown>): Promise<void> {
  const [, error] = await tryCatch(task());
  if (error) console.error(`[webhooks] Could not emit ${label}`, error);
}

/** Emit a live stream event with the stream as it is now. */
export async function emitLiveStreamEvent(type: LiveStreamEventType, liveStreamId: string): Promise<void> {
  await bestEffort(`${type} for ${liveStreamId}`, async () => {
    const stream = await db.query.liveStreams.findFirst({ where: eq(liveStreams.id, liveStreamId) });
    if (!stream) return;
    await emitEvent(stream.orgId, type, presentLiveStream(stream));
  });
}

/**
 * Emit a live stream event with the stream as a status move left it (LIVE-22): read again after the
 * move, a quick next move (connected, then active) would make `live_stream.connected` say `active`.
 */
export async function emitLiveStreamEventWith(type: LiveStreamEventType, stream: LiveStream): Promise<void> {
  await bestEffort(`${type} for ${stream.id}`, async () => {
    await emitEvent(stream.orgId, type, presentLiveStream(stream));
  });
}

/** Emit `live_stream.deleted` for a row that is already gone. */
export async function emitLiveStreamDeleted(stream: LiveStream): Promise<void> {
  await bestEffort(`live_stream.deleted for ${stream.id}`, async () => {
    await emitEvent(stream.orgId, "live_stream.deleted", presentLiveStream(stream));
  });
}

/** Emit `live_session.ended`: the session, with the stream it belongs to. */
export async function emitLiveSessionEnded(session: LiveSession, stream: LiveStream): Promise<void> {
  await bestEffort(`live_session.ended for ${session.id}`, async () => {
    await emitEvent(stream.orgId, "live_session.ended", {
      ...presentLiveSession(session),
      liveStream: presentLiveStream(stream),
    });
  });
}
