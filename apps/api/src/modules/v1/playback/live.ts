import type { LowLatencyResult } from "@server/live/low-latency-origin";
import type { OriginResult } from "@server/live/origin";
import type { LiveStreamLatency, LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";
import type { PlaybackPolicy } from "@vidcastx/database/schema/video-schema";
import { webrtcPath } from "@server/live/ingest";
import {
  cachedLowLatencyMaster,
  lowLatencyOriginOf,
  MEDIAMTX_MULTIVARIANT,
  mediaMtxRenditionPath,
  openLowLatencyFile,
  readLowLatencyPlaylist,
} from "@server/live/low-latency-origin";
import { mediaMtxFor } from "@server/live/mediamtx";
import {
  LIVE_CAPTIONS_PLAYLIST,
  LIVE_MASTER_PLAYLIST,
  openLiveSegment,
  readFinalPlaylist,
  readLivePlaylist,
} from "@server/live/origin";
import { ingestServerOf } from "@server/live/placement";
import { liveSettings } from "@server/live/settings";
import { endWhepSession, sendWhepOffer } from "@server/live/whep";
import { tryCatch } from "@server/utils/try-catch";

import { and, desc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import type { CredentialCheck, PlaybackGrant, SegmentCredentials } from "./delivery";
import type { LowLatencyRendition } from "./low-latency-playlist";
import type { SegmentAccess } from "./urls";
import { cdnFileUrl, checkFileCredentials, deliversThroughCdn, IMMUTABLE, signedCacheControl } from "./delivery";
import { inLiveOrganization } from "./live-organization";
import {
  ARCHIVE_INDEX_PREFIX,
  archiveIndexName,
  composeLowLatencyMaster,
  isMediaMtxPlaylist,
  isRenditionName,
  parseLowLatencyFileName,
  parseMediaMtxMultivariant,
  rewriteLowLatencyMaster,
  rewriteLowLatencyMedia,
  spliceArchive,
  withoutDeltaUpdates,
  workerRenditions,
} from "./low-latency-playlist";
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
  /** The organization that owns the stream; its signing keys may sign tokens for it. */
  orgId: string;
  policy: PlaybackPolicy;
  streamId: string;
  title: string;
  createdAt: Date;
  status: LiveStreamStatus;
  /** Seconds viewers can seek back while live (DVR); 0 when off. */
  dvrWindowSeconds: number;
  /** The open session, while the stream is live (its ID prefixes every segment name). */
  sessionId: string | null;
  /** The open session's latency (`standard` when none is open): `low` plays Low-Latency HLS from MediaMTX. */
  latency: LiveStreamLatency;
  /** When the open session started; null while none is open. */
  sessionStartedAt: Date | null;
  /** When the most recent session ended; null if none ever did, or while a session is open. */
  lastSessionEndedAt: Date | null;
  /** That session's ID (null with `lastSessionEndedAt`): its final playlists are served for a while (LIVE-14). */
  lastSessionId: string | null;
  /** The playback ID of the most recent ended session's recording, once that video is ready (L7). */
  recordingPlaybackId: string | null;
  /** That recording's playback policy: a `signed` one needs its own token (`recordingToken`). */
  recordingPolicy: PlaybackPolicy | null;
  /** The language of the stream's live captions (L12); null when they are off. */
  captionsLanguage: string | null;
  /** Whether the stream opted in to WebRTC playback (WHEP). */
  webrtc: boolean;
  /**
   * The ingest server (MediaMTX) the stream publishes to: the open session's, else the stream's.
   * It serves the session's Low-Latency HLS and the stream's WebRTC viewers.
   */
  ingestServerId: string | null;
}

/** What the captions menu shows for the live subtitles track. */
export const LIVE_CAPTIONS_LABEL = "Live captions";

/** What the playback routes answer for a live stream when there is nothing to serve. */
export type LiveOutcome<T> = { ok: true; value: T } | { ok: false; code: 400 | 401 | 403 | 404 | 503; error: string };

/** A low-latency media playlist and whether it answered a blocking reload (`_HLS_msn`), which a cache may keep. */
export interface LowLatencyPlaylist {
  body: string;
  blocking: boolean;
}

/** The blocking reload parameters of LL-HLS (RFC 8216bis §6.2.5), as a player sends them. */
export interface BlockingReload {
  msn?: string | undefined;
  part?: string | undefined;
  skip?: string | undefined;
}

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
      orgId: true,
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
    where: and(eq(liveStreams.playbackId, playbackId), inLiveOrganization(liveStreams.orgId)),
    with: {
      // At most one session is open, and it is the newest: two rows hold the open one and the last ended one.
      sessions: {
        columns: { id: true, startedAt: true, endedAt: true, latency: true, ingestServerId: true },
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
    orgId: stream.orgId,
    policy: stream.playbackPolicy,
    streamId: stream.id,
    title: stream.name,
    createdAt: stream.createdAt,
    status: stream.status,
    dvrWindowSeconds: stream.dvrWindowSeconds,
    sessionId: open?.id ?? null,
    latency: open?.latency ?? "standard",
    sessionStartedAt: open?.startedAt ?? null,
    lastSessionEndedAt: open ? null : (lastEnded?.endedAt ?? null),
    lastSessionId: open ? null : (lastEnded?.id ?? null),
    recordingPlaybackId: recording?.playbackId ?? null,
    recordingPolicy: recording?.playbackPolicy ?? null,
    captionsLanguage: stream.liveCaptions ? stream.liveCaptionsLanguage : null,
    webrtc: stream.webrtcPlayback,
    ingestServerId: open?.ingestServerId ?? stream.ingestServerId,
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

/**
 * How long after a session ends its viewers still get its playlists, finished with
 * `#EXT-X-ENDLIST`, so a standard HLS player ends the stream instead of failing on a 404
 * (LIVE-14). The worker keeps the session's files for 30 seconds after it ends, so its last
 * segments still load in the first part of this window.
 */
export const ENDED_PLAYLIST_GRACE_MS = 60_000;

/** The session that ended moments ago, whose final playlists are still served; null otherwise. */
function justEndedSession(live: LivePlayable, now: Date = new Date()): string | null {
  if (isPlaying(live) || live.lastSessionId === null || live.lastSessionEndedAt === null) return null;
  if (live.status === "disabled" || live.latency === "low") return null;
  return now.getTime() - live.lastSessionEndedAt.getTime() < ENDED_PLAYLIST_GRACE_MS ? live.lastSessionId : null;
}

/** A media playlist as it ends: `#EXT-X-ENDLIST` appended (once), so players stop at its last segment. */
export function finishPlaylist(playlist: string): string {
  if (/^#EXT-X-ENDLIST\s*$/m.test(playlist)) return playlist;
  return `${playlist.replace(/\s*$/, "")}\n#EXT-X-ENDLIST\n`;
}

function fromOrigin<T>(result: OriginResult<T> | LowLatencyResult<T>, missing: string): LiveOutcome<T> {
  if (result.kind === "ok") return { ok: true, value: result.value };
  if (result.kind === "missing") return { ok: false, code: 404, error: missing };
  if (result.kind === "bad-request") {
    return { ok: false, code: 400, error: "The blocking reload asks for a part too far ahead of the stream" };
  }
  return UNAVAILABLE;
}

const DIGITS = /^\d{1,12}$/;

/**
 * The blocking reload query MediaMTX gets: `_HLS_msn` (with `_HLS_part`) and `_HLS_skip`, exactly
 * as the player sent them when well formed. Null when malformed (the player gets a 400).
 */
function blockingReloadQuery(reload: BlockingReload): URLSearchParams | null {
  const query = new URLSearchParams();
  if (reload.msn !== undefined) {
    if (!DIGITS.test(reload.msn)) return null;
    query.set("_HLS_msn", reload.msn);
  }
  if (reload.part !== undefined) {
    if (!DIGITS.test(reload.part) || reload.msn === undefined) return null;
    query.set("_HLS_part", reload.part);
  }
  if (reload.skip !== undefined) {
    if (reload.skip !== "YES" && reload.skip !== "v2") return null;
    query.set("_HLS_skip", reload.skip);
  }
  return query;
}

/** The MediaMTX HLS server a low-latency session is read from: its ingest server's. */
function originOf(live: LivePlayable): string {
  return lowLatencyOriginOf(ingestServerOf(live));
}

/** One rendition's variant on MediaMTX, read from its multivariant playlist. */
async function readRendition(
  live: LivePlayable,
  rendition: { name: string; bandwidth: number | null },
): Promise<LowLatencyResult<LowLatencyRendition>> {
  const path = mediaMtxRenditionPath(live.streamId, rendition.name);
  const result = await readLowLatencyPlaylist(originOf(live), path, MEDIAMTX_MULTIVARIANT);
  if (result.kind !== "ok") return result;
  const variant = parseMediaMtxMultivariant(result.value);
  if (variant === null) {
    console.error(`[live] MediaMTX's playlist of ${path} has no variant`);
    return { kind: "unavailable" };
  }
  return { kind: "ok", value: { ...rendition, variant } };
}

/**
 * The master playlist of a low-latency session: the worker's master names the renditions it
 * runs, and MediaMTX's playlist of each one gives its variant (cached for a second).
 */
async function buildLowLatencyMaster(live: LivePlayable & { sessionId: string }): Promise<LowLatencyResult<string>> {
  return cachedLowLatencyMaster(live.streamId, live.sessionId, async () => {
    const worker = await readLivePlaylist(live.streamId, LIVE_MASTER_PLAYLIST);
    if (worker.kind !== "ok") return worker;
    const names = workerRenditions(worker.value);
    if (names.length === 0) return { kind: "missing" };
    const renditions: LowLatencyRendition[] = [];
    for (const result of await Promise.all(names.map((name) => readRendition(live, name)))) {
      if (result.kind !== "ok") return result;
      renditions.push(result.value);
    }
    return { kind: "ok", value: composeLowLatencyMaster(renditions) };
  });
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
  if (deliversThroughCdn(live)) return checkFileCredentials(live, access, credentials);
  if (access === "public") return { ok: true, expiresAt: null };
  if (!credentials.token) return { ok: false, code: 401, error: "Playback token required" };
  const expiresAt = await playbackTokenExpiry(credentials.token, live);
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

/** The URL of a file of a session on the CDN, or on this API, which proxies it (token carried for signed streams). */
function sessionFileUrl(
  live: LivePlayable & { sessionId: string },
  file: string,
  grant: PlaybackGrant | undefined,
): string {
  return (
    cdnFileUrl(live, live.sessionId, file, grant) ??
    liveSegmentUrl(live.playbackId, live.policy, live.sessionId, file, grant?.token)
  );
}

/**
 * A low-latency media playlist of MediaMTX with the DVR window in front of it: the worker's copy
 * of the segments MediaMTX no longer holds (`spliceArchive`). Delta updates are off, since a
 * skipped playlist could not take the window. Without the worker's index (yet), MediaMTX's alone.
 */
async function withDvrWindow(
  live: LivePlayable & { sessionId: string },
  rendition: string,
  file: string,
  playlist: string,
): Promise<string> {
  const whole = withoutDeltaUpdates(playlist);
  const index = await readLivePlaylist(live.streamId, archiveIndexName(rendition, file));
  return index.kind === "ok" ? spliceArchive(whole, index.value, live.dvrWindowSeconds) : whole;
}

/**
 * A low-latency file: from MediaMTX while it holds it, then (with a DVR window) from the worker's
 * copy of it, under the same name, so a segment keeps its URL as it moves behind the live edge.
 */
async function openLowLatencyFileOrCopy(
  live: LivePlayable,
  file: { rendition: string; file: string },
  request: LiveSegmentRequest,
): Promise<LowLatencyResult<Response>> {
  const fromMediaMtx = await openLowLatencyFile(
    originOf(live),
    mediaMtxRenditionPath(live.streamId, file.rendition),
    file.file,
    request.method,
  );
  if (fromMediaMtx.kind !== "missing" || live.dvrWindowSeconds <= 0) return fromMediaMtx;
  return openLiveSegment(live.streamId, request.file, request.method);
}

/**
 * The WHEP address of the MediaMTX the stream publishes to (its ingest server): WebRTC viewers
 * read from that server, since only it has the stream. Null when that server offers no WebRTC.
 */
function webrtcBaseUrl(live: LivePlayable): string | null {
  return ingestServerOf(live).webrtcUrl;
}

const TOO_MANY_VIEWERS = {
  ok: false as const,
  code: 503 as const,
  error: "This stream has as many WebRTC viewers as it may; play over HLS",
};

/**
 * True when the stream already has `LIVE_WEBRTC_MAX_VIEWERS` WebRTC viewers (LIVE-16). When the
 * control API cannot be asked, the offer goes on: MediaMTX answering it is the better test.
 */
async function webrtcIsFull(live: LivePlayable): Promise<boolean> {
  const [path, error] = await tryCatch(mediaMtxFor(ingestServerOf(live)).getPath(webrtcPath(live.streamId)));
  if (error) {
    console.error(`[live] Could not count the WebRTC viewers of ${live.streamId}`, error);
    return false;
  }
  return (path?.readers ?? 0) >= liveSettings.webrtcMaxViewers;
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

/** A rendition playlist of the session that just ended, finished (LIVE-14); else why there is none. */
async function finalRendition(
  live: LivePlayable,
  name: string,
  grant: PlaybackGrant | undefined,
): Promise<LiveOutcome<string>> {
  const ended = justEndedSession(live);
  if (ended === null || !isRenditionPlaylistName(name) || name === LIVE_MASTER_PLAYLIST) return notPlaying(live);
  const final = await readFinalPlaylist(ended, name);
  if (final === null) return notPlaying(live);
  const rewritten = rewriteLiveRendition(final, { ...live, sessionId: ended }, grant);
  return { ok: true, value: finishPlaylist(rewritten) };
}

/** A segment of the session that just ended, while its viewers play out its final playlist (LIVE-14). */
async function finalSegment(
  live: LivePlayable,
  request: LiveSegmentRequest,
  expiresAt: Date | null,
): Promise<LiveOutcome<LiveSegment>> {
  const ended = justEndedSession(live);
  if (ended === null || request.version !== ended || !isSessionSegment(request.file, ended)) return notPlaying(live);
  // Only for viewers who were watching: the session's final master playlist was kept.
  if ((await readFinalPlaylist(ended, LIVE_MASTER_PLAYLIST)) === null) return notPlaying(live);
  const result = fromOrigin(await openLiveSegment(live.streamId, request.file, request.method), "Segment not found");
  if (!result.ok) return result.code === 503 ? notPlaying(live) : result;
  const response = result.value;
  return {
    ok: true,
    value: {
      body: request.method === "HEAD" ? null : response.body,
      contentType: response.headers.get("content-type") ?? "video/mp2t",
      contentLength: response.headers.get("content-length"),
      ...liveSegmentCache(live, expiresAt),
    },
  };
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
    if (await webrtcIsFull(live)) return TOO_MANY_VIEWERS;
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
    if (!isPlaying(live)) {
      const ended = justEndedSession(live);
      const final = ended === null ? null : await readFinalPlaylist(ended, LIVE_MASTER_PLAYLIST);
      return final === null ? notPlaying(live) : { ok: true, value: rewriteLiveMaster(final, live.playbackId, token) };
    }
    // No live captions here: they are standard latency only (the worker transcribes its own
    // segments, which a low-latency session does not write, and they trail live by seconds).
    if (live.latency === "low") {
      const result = await buildLowLatencyMaster(live);
      // Until the worker and MediaMTX have output, the stream is not watchable.
      if (result.kind === "missing") return UNAVAILABLE;
      const master = fromOrigin(result, "Playback not found");
      if (!master.ok) return master;
      return {
        ok: true,
        value: rewriteLowLatencyMaster(master.value, playbackBaseUrl(live.playbackId), tokenQuery(token)),
      };
    }
    const result = await readLivePlaylist(live.streamId, LIVE_MASTER_PLAYLIST, live.sessionId);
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
    if (!isPlaying(live)) return finalRendition(live, name, grant);
    // The captions playlist is served as subtitles (`/subtitles/<language>.m3u8`), never as a rendition;
    // the worker's indexes of a low-latency DVR window are read through `lowLatencyPlaylist` only.
    if (
      name === LIVE_MASTER_PLAYLIST ||
      name === LIVE_CAPTIONS_PLAYLIST ||
      !isRenditionPlaylistName(name) ||
      name.startsWith(ARCHIVE_INDEX_PREFIX)
    ) {
      return { ok: false, code: 404, error: "Rendition not found" };
    }
    const playlist = fromOrigin(await readLivePlaylist(live.streamId, name, live.sessionId), "Rendition not found");
    return playlist.ok ? { ok: true, value: rewriteLiveRendition(playlist.value, live, grant) } : playlist;
  },

  /**
   * A low-latency media playlist (`ll/<rendition>/video1_stream.m3u8`) from MediaMTX: blocking
   * reloads (`_HLS_msn`, `_HLS_part`) wait there for the part asked for, delta updates
   * (`_HLS_skip`) pass through, and every init section, segment, part and preload hint points at
   * the session's segment URLs, like the worker's segments.
   */
  async lowLatencyPlaylist(
    live: LivePlayable,
    request: { rendition: string; file: string; reload: BlockingReload },
    grant: PlaybackGrant | undefined,
  ): Promise<LiveOutcome<LowLatencyPlaylist>> {
    if (!isPlaying(live)) return notPlaying(live);
    if (live.latency !== "low" || !isRenditionName(request.rendition) || !isMediaMtxPlaylist(request.file)) {
      return { ok: false, code: 404, error: "Rendition not found" };
    }
    const query = blockingReloadQuery(request.reload);
    if (query === null) return { ok: false, code: 400, error: "Invalid _HLS_msn, _HLS_part or _HLS_skip" };
    // With a DVR window the playlist is served whole (see `withDvrWindow`).
    if (live.dvrWindowSeconds > 0) query.delete("_HLS_skip");

    const path = mediaMtxRenditionPath(live.streamId, request.rendition);
    const result = fromOrigin(
      await readLowLatencyPlaylist(originOf(live), path, request.file, query),
      "Rendition not found",
    );
    if (!result.ok) return result;
    const playlist =
      live.dvrWindowSeconds > 0
        ? await withDvrWindow(live, request.rendition, request.file, result.value)
        : result.value;
    const body = rewriteLowLatencyMedia(playlist, request.rendition, (name) => sessionFileUrl(live, name, grant));
    return { ok: true, value: { body, blocking: query.has("_HLS_msn") } };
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
    if (!isPlaying(live)) return finalSegment(live, request, check.expiresAt);
    if (request.version !== live.sessionId) return notFound;

    const lowLatency = live.latency === "low" ? parseLowLatencyFileName(request.file) : null;
    if (lowLatency === null && !isSessionSegment(request.file, live.sessionId)) return notFound;
    const opened = lowLatency
      ? await openLowLatencyFileOrCopy(live, lowLatency, request)
      : await openLiveSegment(live.streamId, request.file, request.method);

    const result = fromOrigin(opened, "Segment not found");
    if (!result.ok) return result;
    const response = result.value;
    return {
      ok: true,
      value: {
        body: request.method === "HEAD" ? null : response.body,
        contentType: response.headers.get("content-type") ?? (lowLatency ? "video/mp4" : "video/mp2t"),
        contentLength: response.headers.get("content-length"),
        ...liveSegmentCache(live, check.expiresAt),
      },
    };
  },
};
