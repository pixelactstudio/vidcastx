import type { OriginResult } from "@server/live/origin";
import type { LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";
import type { PlaybackPolicy } from "@vidcastx/database/schema/video-schema";
import { LIVE_MASTER_PLAYLIST, openLiveSegment, readLivePlaylist } from "@server/live/origin";

import { desc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import { isRenditionPlaylistName, rewritePlaylistUris } from "./playlist";
import { liveSegmentUrl, playbackBaseUrl, tokenQuery } from "./urls";

/**
 * A live stream as playback sees it. Its status and sessions change while
 * viewers watch, so it is cached for a second only (`cache.ts`), apart from
 * the long-lived video lookups.
 */
export interface LivePlayable {
  kind: "live";
  playbackId: string;
  policy: PlaybackPolicy;
  streamId: string;
  title: string;
  createdAt: Date;
  status: LiveStreamStatus;
  /** Seconds viewers can seek back while live (DVR); 0 when off. */
  dvrWindowSeconds: number;
  /** The open session, while the stream is live (its ID prefixes every segment name). */
  sessionId: string | null;
  /** When the most recent session ended; null if none ever did, or while a session is open. */
  lastSessionEndedAt: Date | null;
  /** The playback ID of the most recent ended session's recording, once that video is ready (L7). */
  recordingPlaybackId: string | null;
}

/** What the playback routes answer for a live stream when there is nothing to serve. */
export type LiveOutcome<T> = { ok: true; value: T } | { ok: false; code: 404 | 503; error: string };

/** A live segment, streamed from the worker. */
export interface LiveSegment {
  body: Response["body"];
  contentType: string;
  contentLength: string | null;
}

/** A plain segment file of the live worker (`<session id>_<rendition>_<n>.ts`), never a path. */
const LIVE_SEGMENT_NAME = /^[\w-]+\.ts$/;

/** Load the live stream behind `playbackId`, with its latest sessions, from the database. */
export async function loadLivePlayable(playbackId: string): Promise<LivePlayable | null> {
  const stream = await db.query.liveStreams.findFirst({
    columns: {
      id: true,
      playbackId: true,
      playbackPolicy: true,
      name: true,
      status: true,
      dvrWindowSeconds: true,
      createdAt: true,
    },
    where: eq(liveStreams.playbackId, playbackId),
    with: {
      // At most one session is open, and it is the newest: two rows hold the open one and the last ended one.
      sessions: {
        columns: { id: true, endedAt: true },
        orderBy: (session) => [desc(session.startedAt), desc(session.id)],
        limit: 2,
        with: { recordingVideo: { columns: { playbackId: true, status: true, deletedAt: true } } },
      },
    },
  });
  if (!stream) return null;

  const [latest] = stream.sessions;
  const open = latest?.endedAt === null ? latest : undefined;
  const lastEnded = stream.sessions.find((session) => session.endedAt !== null);
  const recording = lastEnded?.recordingVideo;
  return {
    kind: "live",
    playbackId: stream.playbackId,
    policy: stream.playbackPolicy,
    streamId: stream.id,
    title: stream.name,
    createdAt: stream.createdAt,
    status: stream.status,
    dvrWindowSeconds: stream.dvrWindowSeconds,
    sessionId: open?.id ?? null,
    lastSessionEndedAt: open ? null : (lastEnded?.endedAt ?? null),
    recordingPlaybackId:
      recording && recording.status === "ready" && recording.deletedAt === null ? recording.playbackId : null,
  };
}

/**
 * Whether viewers can watch: the worker produces output (`active`), or the
 * encoder dropped and may come back within the reconnect window (`disconnected`).
 */
export function isPlaying(live: LivePlayable): live is LivePlayable & { sessionId: string } {
  return (live.status === "active" || live.status === "disconnected") && live.sessionId !== null;
}

/** Why a live stream has nothing to play right now. */
function notPlaying(live: LivePlayable): { ok: false; code: 404; error: string } {
  switch (live.status) {
    case "disabled": {
      return { ok: false, code: 404, error: "The live stream is disabled" };
    }
    case "connected": {
      return { ok: false, code: 404, error: "The live stream is starting" };
    }
    case "idle":
    case "active":
    case "disconnected": {
      if (live.lastSessionEndedAt) return { ok: false, code: 404, error: "The live stream has ended" };
      return { ok: false, code: 404, error: "The live stream is not live" };
    }
  }
}

const UNAVAILABLE = { ok: false as const, code: 503 as const, error: "The live stream is temporarily unavailable" };

function fromOrigin<T>(result: OriginResult<T>, missing: string): LiveOutcome<T> {
  if (result.kind === "ok") return { ok: true, value: result.value };
  if (result.kind === "missing") return { ok: false, code: 404, error: missing };
  return UNAVAILABLE;
}

/** Point each variant of the worker's master playlist at this API's rendition route. */
export function rewriteLiveMaster(master: string, playbackId: string, token: string | undefined): string {
  const base = playbackBaseUrl(playbackId);
  const query = tokenQuery(token);
  return rewritePlaylistUris(master, (uri) => (isRenditionPlaylistName(uri) ? `${base}/${uri}${query}` : null));
}

/** Point each segment of the current session at this API's segment route. */
export function rewriteLiveRendition(
  playlist: string,
  live: { playbackId: string; policy: PlaybackPolicy; sessionId: string },
  token: string | undefined,
): string {
  return rewritePlaylistUris(playlist, (uri) =>
    isSessionSegment(uri, live.sessionId)
      ? liveSegmentUrl(live.playbackId, live.policy, live.sessionId, uri, token)
      : null,
  );
}

function isSessionSegment(file: string, sessionId: string): boolean {
  return LIVE_SEGMENT_NAME.test(file) && file.startsWith(`${sessionId}_`);
}

export const LivePlayback = {
  /** The master playlist, its variants pointing back at this API (token carried along). */
  async masterPlaylist(live: LivePlayable, token: string | undefined): Promise<LiveOutcome<string>> {
    if (!isPlaying(live)) return notPlaying(live);
    const result = await readLivePlaylist(live.streamId, LIVE_MASTER_PLAYLIST);
    // The worker writes the master with the first segments: until then the stream is not watchable.
    if (result.kind === "missing") return UNAVAILABLE;
    const master = fromOrigin(result, "Playback not found");
    return master.ok ? { ok: true, value: rewriteLiveMaster(master.value, live.playbackId, token) } : master;
  },

  /** A rendition playlist (`720p.m3u8`, `source.m3u8`, …) with its segments pointing at this API. */
  async renditionPlaylist(live: LivePlayable, name: string, token: string | undefined): Promise<LiveOutcome<string>> {
    if (!isPlaying(live)) return notPlaying(live);
    if (name === LIVE_MASTER_PLAYLIST || !isRenditionPlaylistName(name)) {
      return { ok: false, code: 404, error: "Rendition not found" };
    }
    const playlist = fromOrigin(await readLivePlaylist(live.streamId, name), "Rendition not found");
    return playlist.ok ? { ok: true, value: rewriteLiveRendition(playlist.value, live, token) } : playlist;
  },

  /**
   * One segment of the current session, from the worker. `access` and
   * `version` must be the ones the rendition playlist wrote: the stream's
   * policy and its open session.
   */
  async segment(
    live: LivePlayable,
    request: { access: string; version: string; file: string; method: "GET" | "HEAD" },
  ): Promise<LiveOutcome<LiveSegment>> {
    const notFound = { ok: false as const, code: 404 as const, error: "Segment not found" };
    if (!isPlaying(live)) return notPlaying(live);
    if (request.access !== live.policy || request.version !== live.sessionId) return notFound;
    if (!isSessionSegment(request.file, live.sessionId)) return notFound;

    const result = fromOrigin(await openLiveSegment(live.streamId, request.file, request.method), "Segment not found");
    if (!result.ok) return result;
    const response = result.value;
    return {
      ok: true,
      value: {
        body: request.method === "HEAD" ? null : response.body,
        contentType: response.headers.get("content-type") ?? "video/mp2t",
        contentLength: response.headers.get("content-length"),
      },
    };
  },
};
