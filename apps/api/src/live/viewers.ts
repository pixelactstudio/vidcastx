import type { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { createHash } from "node:crypto";

import { redis } from "@vidcastx/redis";

import { tryCatch } from "../utils/try-catch";
import { webrtcPath } from "./ingest";
import { mediaMtxFor } from "./mediamtx";
import { ingestServerOf } from "./placement";

/**
 * Who is watching a live session. HLS players reload their media playlist every few seconds (from
 * this API, with or without a CDN in front of the segments), so each reload marks its viewer in a
 * sorted set scored by time. WebRTC viewers fetch no playlist: MediaMTX counts them.
 */
const VIEWER_WINDOW_MS = 30_000;
const VIEWER_SET_TTL_SECONDS = 120;

function viewersKey(sessionId: string): string {
  return `live:viewers:${sessionId}`;
}

/** Mark a viewer (address and browser, hashed) as watching. Counting never fails a playback request. */
export async function recordLiveViewer(sessionId: string | null, viewer: { ip: string; userAgent: string }) {
  if (sessionId === null) return;
  const member = createHash("sha256").update(`${viewer.ip}\n${viewer.userAgent}`).digest("base64url").slice(0, 22);
  const key = viewersKey(sessionId);
  const [, error] = await tryCatch(
    redis.pipeline().zadd(key, Date.now(), member).expire(key, VIEWER_SET_TTL_SECONDS).exec(),
  );
  if (error) console.error(`[live] Could not count a viewer of session ${sessionId}`, error);
}

async function playlistViewers(sessionId: string): Promise<number> {
  const key = viewersKey(sessionId);
  await redis.zremrangebyscore(key, "-inf", Date.now() - VIEWER_WINDOW_MS);
  return redis.zcard(key);
}

async function webrtcViewers(serverId: string | null, streamId: string): Promise<number> {
  const path = await mediaMtxFor(ingestServerOf({ ingestServerId: serverId })).getPath(webrtcPath(streamId));
  return path?.readers ?? 0;
}

/** Viewers of the open session right now; null when they cannot be counted. */
export async function countLiveViewers(
  stream: Pick<typeof liveStreams.$inferSelect, "id" | "webrtcPlayback" | "ingestServerId">,
  session: Pick<typeof liveSessions.$inferSelect, "id" | "ingestServerId">,
): Promise<number | null> {
  const [counts, error] = await tryCatch(
    Promise.all([
      playlistViewers(session.id),
      stream.webrtcPlayback ? webrtcViewers(session.ingestServerId ?? stream.ingestServerId, stream.id) : 0,
    ]),
  );
  if (error) {
    console.error(`[live] Could not count the viewers of ${stream.id}`, error);
    return null;
  }
  return counts[0] + counts[1];
}
