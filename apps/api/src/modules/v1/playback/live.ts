import type { OriginResult } from "@server/live/origin";
import type { LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";
import type { PlaybackPolicy } from "@vidcastx/database/schema/video-schema";
import { LIVE_CAPTIONS_PLAYLIST, LIVE_MASTER_PLAYLIST, openLiveSegment, readLivePlaylist } from "@server/live/origin";
import { ingestServerOf } from "@server/live/placement";
import { endWhepSession, sendWhepOffer } from "@server/live/whep";

import { desc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import type { CredentialCheck, PlaybackGrant, SegmentCredentials } from "./delivery";
import type { SegmentAccess } from "./urls";
import { cdnFileUrl, checkFileCredentials, deliversThroughCdn, IMMUTABLE, signedCacheControl } from "./delivery";
import { addSubtitleRenditions, isRenditionPlaylistName, rewritePlaylistUris } from "./playlist";
import { playbackTokenExpiry } from "./token";
import { liveSegmentUrl, playbackBaseUrl, subtitlePlaylistUrl, tokenQuery, whepUrl } from "./urls";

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
  /** That recording's playback policy: a `signed` one needs its own token (`recordingToken`). */
  recordingPolicy: PlaybackPolicy | null;
  /** The language of the stream's live captions (L12); null when they are off. */
  captionsLanguage: string | null;
  /** Whether the stream opted in to WebRTC playback (WHEP). */
  webrtc: boolean;
  /** The ingest server (MediaMTX) the stream publishes to, which also serves its WebRTC viewers. */
  ingestServerId: string | null;
}

/** What the captions menu shows for the live subtitles track. */
export const LIVE_CAPTIONS_LABEL = "Live captions";

/** What the playback routes answer for a live stream when there is nothing to serve. */
export type LiveOutcome<T> = { ok: true; value: T } | { ok: false; code: 400 | 401 | 403 | 404 | 503; error: string };

/** A live segment, streamed from the worker, with the cache rules for it. */
export interface LiveSegment {
  body: Response["body"];
  contentType: string;
  contentLength: string | null;
  cacheControl: string;
  /** For the CDN only (RFC 9213): a signed segment it may keep while browsers keep it privately. */
  cdnCacheControl: string | null;
}

/** One live segment request, as the route parses it from the path and query. */
export interface LiveSegmentRequest {
  access: string;
  version: string;
  file: string;
  credentials: SegmentCredentials;
  method: "GET" | "HEAD";
}

/**
 * A plain segment file of the live worker, never a path: a video segment
 * (`<session id>_<rendition>_<n>.ts`) or a live captions segment (`<session id>_captions_<n>.vtt`).
 */
const LIVE_SEGMENT_NAME = /^[\w-]+\.(?:ts|vtt)$/;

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
      liveCaptions: true,
      liveCaptionsLanguage: true,
      webrtcPlayback: true,
      ingestServerId: true,
    },
    where: eq(liveStreams.playbackId, playbackId),
    with: {
      // At most one session is open, and it is the newest: two rows hold the open one and the last ended one.
      sessions: {
        columns: { id: true, endedAt: true },
        orderBy: (session) => [desc(session.startedAt), desc(session.id)],
        limit: 2,
        with: {
          recordingVideo: { columns: { playbackId: true, playbackPolicy: true, status: true, deletedAt: true } },
        },
      },
    },
  });
  if (!stream) return null;

  const [latest] = stream.sessions;
  const open = latest?.endedAt === null ? latest : undefined;
  const lastEnded = stream.sessions.find((session) => session.endedAt !== null);
  const candidate = lastEnded?.recordingVideo;
  const recording = candidate && candidate.status === "ready" && candidate.deletedAt === null ? candidate : null;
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
    recordingPlaybackId: recording?.playbackId ?? null,
    recordingPolicy: recording?.playbackPolicy ?? null,
    captionsLanguage: stream.liveCaptions ? stream.liveCaptionsLanguage : null,
    webrtc: stream.webrtcPlayback,
    ingestServerId: stream.ingestServerId,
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

/**
 * Offer the live captions as a subtitles rendition, once the worker writes
 * them: a session that started before captions were turned on, or a worker
 * without speech-to-text, has no captions playlist, and the master stays as it is.
 */
async function withLiveCaptions(master: string, live: LivePlayable, token: string | undefined): Promise<string> {
  if (live.captionsLanguage === null) return master;
  const captions = await readLivePlaylist(live.streamId, LIVE_CAPTIONS_PLAYLIST);
  if (captions.kind !== "ok") return master;
  return addSubtitleRenditions(master, [
    {
      language: live.captionsLanguage,
      name: LIVE_CAPTIONS_LABEL,
      uri: subtitlePlaylistUrl(live.playbackId, live.captionsLanguage, token),
    },
  ]);
}

/**
 * Point each segment of the current session at its stable URL: on the CDN when the stream's
 * files go through it (B6's `cdnFileUrl`, the session ID as the version), else on this API, which
 * proxies it from the worker. Live segments are never presigned: they are not in the bucket.
 */
export function rewriteLiveRendition(
  playlist: string,
  live: { playbackId: string; policy: PlaybackPolicy; sessionId: string },
  grant: PlaybackGrant | undefined,
): string {
  return rewritePlaylistUris(playlist, (uri) => {
    if (!isSessionSegment(uri, live.sessionId)) return null;
    return (
      cdnFileUrl(live, live.sessionId, uri, grant) ??
      liveSegmentUrl(live.playbackId, live.policy, live.sessionId, uri, grant?.token)
    );
  });
}

function isSegmentAccess(value: string): value is SegmentAccess {
  return value === "public" || value === "signed";
}

/**
 * Whether a live segment request may be served, and until when. Through the CDN, the same check as
 * a video's files (the playback token, or Bunny's); otherwise this API is the only way in, and a
 * signed stream's segment needs the playback token, as its playlists do.
 */
async function checkLiveCredentials(
  live: LivePlayable,
  access: SegmentAccess,
  credentials: SegmentCredentials,
): Promise<CredentialCheck> {
  if (deliversThroughCdn(live)) return checkFileCredentials(live.playbackId, access, credentials);
  if (access === "public") return { ok: true, expiresAt: null };
  if (!credentials.token) return { ok: false, code: 401, error: "Playback token required" };
  const expiresAt = await playbackTokenExpiry(credentials.token, live.playbackId);
  return expiresAt ? { ok: true, expiresAt } : { ok: false, code: 403, error: "Invalid or expired playback token" };
}

/** Segment names carry their session, so a segment never changes: a year, private until the token expires when signed. */
function liveSegmentCache(live: LivePlayable, expiresAt: Date | null) {
  if (expiresAt === null) return { cacheControl: IMMUTABLE, cdnCacheControl: null };
  return { cacheControl: signedCacheControl(expiresAt), cdnCacheControl: deliversThroughCdn(live) ? IMMUTABLE : null };
}

function isSessionSegment(file: string, sessionId: string): boolean {
  return LIVE_SEGMENT_NAME.test(file) && file.startsWith(`${sessionId}_`);
}

/**
 * The WHEP address of the MediaMTX the stream publishes to (its ingest server): WebRTC viewers
 * read from that server, since only it has the stream. Null when that server offers no WebRTC.
 */
function webrtcBaseUrl(live: LivePlayable): string | null {
  return ingestServerOf(live).webrtcUrl;
}

/** Why WebRTC playback is not offered, when it is not (`null` when it is). */
function webrtcRefusal(live: LivePlayable): { ok: false; code: 404; error: string } | null {
  if (webrtcBaseUrl(live) === null || !live.webrtc) {
    return { ok: false, code: 404, error: "WebRTC playback is not enabled for this stream" };
  }
  return isPlaying(live) ? null : notPlaying(live);
}

/**
 * The WHEP URL players post their offer to, while the stream plays and has WebRTC playback
 * (the install's and its own); null otherwise, and players use `playbackUrl` (HLS).
 */
export function liveWebrtcUrl(live: LivePlayable, token: string | undefined): string | null {
  return webrtcRefusal(live) === null ? whepUrl(live.playbackId, token) : null;
}

export const LivePlayback = {
  /**
   * Hands a viewer's SDP offer to MediaMTX (WHEP) and returns its answer and the session ID that
   * ends the session. The caller has checked the playback token; MediaMTX checks it again.
   */
  async whepOffer(
    live: LivePlayable,
    sdp: string,
    token: string | undefined,
  ): Promise<LiveOutcome<{ answer: string; sessionId: string }>> {
    const refused = webrtcRefusal(live);
    const baseUrl = webrtcBaseUrl(live);
    if (refused !== null || baseUrl === null) return refused ?? UNAVAILABLE;
    const result = await sendWhepOffer({ baseUrl, streamId: live.streamId, playbackId: live.playbackId, token, sdp });
    if (!result.ok) return result;
    return { ok: true, value: { answer: result.answer, sessionId: result.sessionId } };
  },

  /** Ends a viewer's WebRTC session; false when MediaMTX did not know it. */
  async endWhep(live: LivePlayable, sessionId: string): Promise<boolean> {
    const baseUrl = webrtcBaseUrl(live);
    if (baseUrl === null) return false;
    return endWhepSession(baseUrl, live.streamId, sessionId);
  },

  /** The master playlist, its variants pointing back at this API (token carried along). */
  async masterPlaylist(live: LivePlayable, token: string | undefined): Promise<LiveOutcome<string>> {
    if (!isPlaying(live)) return notPlaying(live);
    const result = await readLivePlaylist(live.streamId, LIVE_MASTER_PLAYLIST);
    // The worker writes the master with the first segments: until then the stream is not watchable.
    if (result.kind === "missing") return UNAVAILABLE;
    const master = fromOrigin(result, "Playback not found");
    if (!master.ok) return master;
    const rewritten = rewriteLiveMaster(master.value, live.playbackId, token);
    return { ok: true, value: await withLiveCaptions(rewritten, live, token) };
  },

  /**
   * The live captions' subtitles playlist (`<language>.m3u8`), its WebVTT
   * segments pointing at the segment route like the video's (on the CDN in CDN mode).
   */
  async subtitlePlaylist(
    live: LivePlayable,
    file: string,
    grant: PlaybackGrant | undefined,
  ): Promise<LiveOutcome<string>> {
    if (live.captionsLanguage === null || file !== `${live.captionsLanguage}.m3u8`) {
      return { ok: false, code: 404, error: "Subtitles not found" };
    }
    if (!isPlaying(live)) return notPlaying(live);
    const playlist = fromOrigin(await readLivePlaylist(live.streamId, LIVE_CAPTIONS_PLAYLIST), "Subtitles not found");
    return playlist.ok ? { ok: true, value: rewriteLiveRendition(playlist.value, live, grant) } : playlist;
  },

  /** A rendition playlist (`720p.m3u8`, `source.m3u8`, …) with its segments pointing at this API. */
  async renditionPlaylist(
    live: LivePlayable,
    name: string,
    grant: PlaybackGrant | undefined,
  ): Promise<LiveOutcome<string>> {
    if (!isPlaying(live)) return notPlaying(live);
    // The captions playlist is served as subtitles (`/subtitles/<language>.m3u8`), never as a rendition.
    if (name === LIVE_MASTER_PLAYLIST || name === LIVE_CAPTIONS_PLAYLIST || !isRenditionPlaylistName(name)) {
      return { ok: false, code: 404, error: "Rendition not found" };
    }
    const playlist = fromOrigin(await readLivePlaylist(live.streamId, name), "Rendition not found");
    return playlist.ok ? { ok: true, value: rewriteLiveRendition(playlist.value, live, grant) } : playlist;
  },

  /**
   * One segment of the current session, from the worker. `access` and
   * `version` must be the ones the rendition playlist wrote: the stream's
   * policy and its open session. Also the CDN's origin for live segments.
   */
  async segment(live: LivePlayable, request: LiveSegmentRequest): Promise<LiveOutcome<LiveSegment>> {
    const notFound = { ok: false as const, code: 404 as const, error: "Segment not found" };
    if (!isSegmentAccess(request.access)) return notFound;
    // A stream made private stops being served under its public URLs at once.
    if (request.access !== live.policy) return notFound;
    const check = await checkLiveCredentials(live, request.access, request.credentials);
    if (!check.ok) return check;
    if (!isPlaying(live)) return notPlaying(live);
    if (request.version !== live.sessionId || !isSessionSegment(request.file, live.sessionId)) return notFound;

    const result = fromOrigin(await openLiveSegment(live.streamId, request.file, request.method), "Segment not found");
    if (!result.ok) return result;
    const response = result.value;
    return {
      ok: true,
      value: {
        body: request.method === "HEAD" ? null : response.body,
        contentType: response.headers.get("content-type") ?? "video/mp2t",
        contentLength: response.headers.get("content-length"),
        ...liveSegmentCache(live, check.expiresAt),
      },
    };
  },
};
