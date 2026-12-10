import type { CaptionKind } from "@vidcastx/database/schema/caption-schema";
import type { AssetType, PlaybackPolicy } from "@vidcastx/database/schema/video-schema";
import type { ObjectInfo, ObjectStreamResult } from "@vidcastx/storage";
import { videoTranscript } from "@server/ai/read";
import { objectStorage } from "@server/lib/object-storage";
import { liveSettings } from "@server/live/settings";

import { and, asc, eq, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { redis } from "@vidcastx/redis";

import type { PlaybackGrant, SegmentCredentials } from "./delivery";
import type { LivePlayable } from "./live";
import type { SegmentAccess } from "./urls";
import { cachedLivePlayable, cachedPlayable, cachedPlaylist, peekLivePlayable } from "./cache";
import { cdnFileUrl, checkFileCredentials, deliversThroughCdn, IMMUTABLE, signedCacheControl } from "./delivery";
import { isPlaying, liveWebrtcUrl, loadLivePlayable } from "./live";
import { inLiveOrganization } from "./live-organization";
import {
  addSubtitleRenditions,
  isRenditionPlaylistName,
  playlistUris,
  resolvePlaylistKey,
  rewritePlaylistUris,
  subtitleMediaPlaylist,
} from "./playlist";
import { rewriteStoryboardSheets, storyboardSheetUris } from "./storyboard";
import { playbackTokenExpiry, signPlaybackToken } from "./token";
import {
  captionsUrl,
  masterPlaylistUrl,
  playbackBaseUrl,
  posterUrl,
  previewUrl,
  storyboardUrl,
  subtitlePlaylistUrl,
  tokenQuery,
} from "./urls";

/**
 * Lifetime of presigned segment URLs. A VOD player fetches a media playlist
 * once and then requests its segments for the whole viewing session, so the
 * URLs must outlive a typical watch (pauses included) but no more.
 */
export const SEGMENT_URL_TTL_SECONDS = 2 * 60 * 60;

/** Media segments the CDN origin serves from a video's HLS folder, by extension, with their type. */
const SEGMENT_TYPES: Record<string, string> = {
  ts: "video/mp2t",
  m4s: "video/iso.segment",
  mp4: "video/mp4",
  aac: "audio/aac",
  m4a: "audio/mp4",
};

/** Storyboard sprite sheets the CDN origin serves from a video's storyboard folder. */
const SHEET_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/** A plain file name (never a path, never a query), with its extension captured. */
const PLAIN_FILE = /^[\w-]+\.(\w+)$/;

/** CDN URL versions of storyboard sheets start with this; HLS segment versions are plain numbers. */
const STORYBOARD_VERSION_PREFIX = "sb-";

/** A viewer is counted once per video within this window. */
export const VIEW_DEDUPE_WINDOW_SECONDS = 30 * 60;

/** A ready video, as playback sees it. */
export interface VideoPlayable {
  kind: "video";
  playbackId: string;
  policy: PlaybackPolicy;
  storageKeys: Map<AssetType, string>;
  /** Changes whenever the transcoder writes the playlists again; null without playlists. */
  playlistVersion: string | null;
  /** Changes whenever the storyboard is written again; null without a storyboard. */
  storyboardVersion: string | null;
  title: string;
  description: string | null;
  duration: number | null;
  resolution: string | null;
  aspectRatio: string | null;
  createdAt: Date;
  /** Every caption track, oldest first. */
  captions: PlayableCaption[];
  chapters: PlaybackChapter[];
}

/** A caption track as playback serves it; the storage key never leaves the API. */
interface PlayableCaption {
  language: string;
  label: string;
  storageKey: string;
  kind: CaptionKind;
  isDefault: boolean;
  forced: boolean;
}

/** What a playback ID names: a ready video or a live stream (with live streaming on). */
export type Playable = VideoPlayable | LivePlayable;

/** One chapter marker on the watch page. Filled in by the AI phase. */
export interface PlaybackChapter {
  /** Start time in seconds. */
  start: number;
  title: string;
}

/** One caption track a player can offer. */
export interface PlaybackCaption {
  language: string;
  label: string;
  /** WebVTT file URL. */
  url: string;
  /** Shown without the viewer turning captions on (CFGO-05). */
  default: boolean;
  forced: boolean;
  kind: CaptionKind;
}

/** Everything a watch or embed page needs, and nothing else. */
export interface PlaybackMetadata {
  playbackId: string;
  title: string;
  description: string | null;
  status: "ready";
  duration: number | null;
  resolution: string | null;
  aspectRatio: string | null;
  posterUrl: string | null;
  previewUrl: string | null;
  playbackUrl: string | null;
  storyboardUrl: string | null;
  createdAt: Date;
  chapters: PlaybackChapter[];
  captions: PlaybackCaption[];
  /** True for a live stream. */
  live: boolean;
  /** The live stream's status; null for a video. */
  liveStatus: LivePlayable["status"] | null;
  /** The open session's latency (`low`: Low-Latency HLS, so players tune for it); null for a video or while not live. */
  liveLatency: LivePlayable["latency"] | null;
  /** Seconds a viewer can seek back while the stream is live (0: DVR off); null for a video. */
  dvrWindowSeconds: number | null;
  /** ISO time the stream's most recent session ended; null if never, while a session is open, or for a video. */
  lastSessionEndedAt: string | null;
  /** The playback ID of the most recent ended session's recording once it is ready; else null. */
  recordingPlaybackId: string | null;
  /** A playback token for a `signed` recording, minted only for a viewer holding a valid stream token; else null. */
  recordingToken: string | null;
  /** The WHEP endpoint while the live stream plays and offers WebRTC playback; else null (HLS only). */
  webrtcUrl: string | null;
}

export type PlaybackAccess =
  | { ok: true; playable: Playable; token: string | undefined; grant: PlaybackGrant | undefined }
  | { ok: false; code: 401 | 403 | 404; error: string };

/** One segment request, as the routes parse it from the path. */
export interface SegmentRequest {
  playbackId: string;
  access: string;
  version: string;
  file: string;
  credentials: SegmentCredentials;
}

/** A segment the origin may serve: its storage key, content type and the cache rules for it. */
export interface ServableSegment {
  key: string;
  contentType: string;
  cacheControl: string;
  /** For the CDN only (RFC 9213), when it may cache longer than browsers. */
  cdnCacheControl: string | null;
}

export type SegmentAccessResult =
  | { ok: true; segment: ServableSegment }
  | { ok: false; code: 401 | 403 | 404; error: string };

/** A ready, non-trashed video of a live organization for this playback ID, with its asset keys, from the database. */
async function loadPlayable(playbackId: string): Promise<VideoPlayable | null> {
  const video = await db.query.videos.findFirst({
    columns: {
      playbackId: true,
      playbackPolicy: true,
      title: true,
      description: true,
      duration: true,
      resolution: true,
      aspectRatio: true,
      createdAt: true,
    },
    where: and(
      eq(videos.playbackId, playbackId),
      eq(videos.status, "ready"),
      isNull(videos.deletedAt),
      inLiveOrganization(videos.orgId),
    ),
    with: {
      assets: { columns: { type: true, storageKey: true, updatedAt: true } },
      captionTracks: {
        columns: { language: true, label: true, storageKey: true, kind: true, isDefault: true, forced: true },
        orderBy: (track) => [asc(track.createdAt), asc(track.language)],
      },
      chapters: {
        columns: { timestamp: true, title: true },
        where: (chapter) => isNull(chapter.deletedAt),
        orderBy: (chapter) => [asc(chapter.timestamp)],
      },
    },
  });
  if (!video) return null;
  const playlist = video.assets.find((a) => a.type === "hls_playlist");
  const storyboard = video.assets.find((a) => a.type === "storyboard");
  return {
    kind: "video",
    playbackId: video.playbackId,
    policy: video.playbackPolicy,
    storageKeys: new Map(video.assets.map((a) => [a.type, a.storageKey])),
    // The transcoder's report upserts the playlist asset, which moves `updatedAt`.
    playlistVersion: playlist ? String(playlist.updatedAt.getTime()) : null,
    storyboardVersion: storyboard ? String(storyboard.updatedAt.getTime()) : null,
    title: video.title,
    description: video.description,
    duration: video.duration,
    resolution: video.resolution,
    aspectRatio: video.aspectRatio,
    createdAt: video.createdAt,
    captions: video.captionTracks,
    chapters: video.chapters.map((c) => ({ start: c.timestamp, title: c.title })),
  };
}

/**
 * The video or live stream behind `playbackId`, cached in Redis (see
 * `cache.ts`). Live streams only resolve while live streaming is on; a cached
 * live lookup is checked first so a live viewer never queries the videos.
 */
async function findPlayable(playbackId: string): Promise<Playable | null> {
  if (liveSettings.enabled) {
    const live = await peekLivePlayable(playbackId);
    if (live) return live;
  }
  const video = await cachedPlayable(playbackId, loadPlayable);
  if (video || !liveSettings.enabled) return video;
  return cachedLivePlayable(playbackId, loadLivePlayable);
}

/** A playlist file of `playable`, cached by key and playlist version. */
function readPlaylist(playable: VideoPlayable, key: string): Promise<string | null> {
  const version = playable.playlistVersion;
  if (version === null) return objectStorage().readText(key);
  return cachedPlaylist(key, version, (k) => objectStorage().readText(k));
}

function viewKey(playbackId: string, viewerId: string): string {
  return `playback:view:${playbackId}:${viewerId}`;
}

function directoryOf(key: string): string {
  return key.slice(0, key.lastIndexOf("/"));
}

/** A folder of a video's files the CDN origin serves, and which files in it. */
interface OriginFolder {
  dir: string;
  types: Record<string, string>;
}

/** The folder a CDN URL `version` names for `playable`: its HLS files, or its storyboard sheets. */
function originFolder(playable: VideoPlayable, version: string): OriginFolder | null {
  if (version.startsWith(STORYBOARD_VERSION_PREFIX)) {
    const key = playable.storageKeys.get("storyboard");
    const current = playable.storyboardVersion;
    if (!key || current === null || version !== `${STORYBOARD_VERSION_PREFIX}${current}`) return null;
    return { dir: directoryOf(key), types: SHEET_TYPES };
  }
  const key = playable.storageKeys.get("hls_playlist");
  if (!key || playable.playlistVersion === null || version !== playable.playlistVersion) return null;
  return { dir: directoryOf(key), types: SEGMENT_TYPES };
}

/** The content type of `file` when it is a plain file name of one of `types`, else undefined. */
function fileType(file: string, types: Record<string, string>): string | undefined {
  const extension = PLAIN_FILE.exec(file)?.[1];
  return extension ? types[extension.toLowerCase()] : undefined;
}

/**
 * Where a file a playlist or storyboard references is fetched from: a stable CDN URL when the file
 * is one the origin serves (see `cdnFileUrl`), else a presigned storage URL.
 */
async function deliveredUrl(
  playable: VideoPlayable,
  grant: PlaybackGrant | undefined,
  file: { uri: string; key: string; version: string | null; types: Record<string, string> },
): Promise<string> {
  const servable = file.version !== null && fileType(file.uri, file.types) !== undefined;
  const stable = servable && file.version !== null ? cdnFileUrl(playable, file.version, file.uri, grant) : null;
  return stable ?? (await objectStorage().signedGetUrl(file.key, SEGMENT_URL_TTL_SECONDS));
}

function isSegmentAccess(value: string): value is SegmentAccess {
  return value === "public" || value === "signed";
}

/**
 * A token for the stream's `signed` recording, so a viewer of a signed stream can switch to it
 * without asking the owner's server again. Only for a viewer the stream's own token admitted, and
 * never valid longer than that token: the recording is no more open than the stream was.
 */
async function recordingToken(
  live: LivePlayable,
  grant: PlaybackGrant | undefined,
  now: Date = new Date(),
): Promise<string | null> {
  if (live.recordingPlaybackId === null || live.recordingPolicy !== "signed" || !grant) return null;
  const ttlSeconds = Math.floor((grant.expiresAt.getTime() - now.getTime()) / 1000);
  if (ttlSeconds <= 0) return null;
  const minted = await signPlaybackToken(live.recordingPlaybackId, ttlSeconds, now);
  return minted.token;
}

/** Live metadata: playable while the stream is `active` or reconnecting; no duration, chapters or captions. */
async function liveMetadata(live: LivePlayable, grant: PlaybackGrant | undefined): Promise<PlaybackMetadata> {
  const token = grant?.token;
  return {
    playbackId: live.playbackId,
    title: live.title,
    description: null,
    status: "ready",
    duration: null,
    resolution: null,
    aspectRatio: null,
    posterUrl: null,
    previewUrl: null,
    playbackUrl: isPlaying(live) ? masterPlaylistUrl(live.playbackId, token) : null,
    storyboardUrl: null,
    createdAt: live.createdAt,
    chapters: [],
    captions: [],
    live: true,
    liveStatus: live.status,
    liveLatency: isPlaying(live) ? live.latency : null,
    dvrWindowSeconds: live.dvrWindowSeconds,
    lastSessionEndedAt: live.lastSessionEndedAt?.toISOString() ?? null,
    recordingPlaybackId: live.recordingPlaybackId,
    recordingToken: await recordingToken(live, grant),
    webrtcUrl: liveWebrtcUrl(live, token),
  };
}

export const PlaybackService = {
  /** The video or live stream behind `playbackId` (cached), with no access check. */
  lookup: findPlayable,

  /**
   * Decide whether a request may play `playbackId`: 404 unless the video is
   * ready and not trashed (or a live stream, with live on); `signed` ones also need a valid `token`.
   */
  async authorize(playbackId: string, token: string | undefined): Promise<PlaybackAccess> {
    const playable = await findPlayable(playbackId);
    if (!playable) return { ok: false, code: 404, error: "Playback not found" };
    if (playable.policy === "public") return { ok: true, playable, token: undefined, grant: undefined };

    if (!token) return { ok: false, code: 401, error: "Playback token required" };
    const expiresAt = await playbackTokenExpiry(token, playbackId);
    if (!expiresAt) return { ok: false, code: 403, error: "Invalid or expired playback token" };
    return { ok: true, playable, token, grant: { token, expiresAt } };
  },

  /** The public watch/embed metadata; every URL carries the token of `grant` for a `signed` video or stream. */
  async metadata(playable: Playable, grant: PlaybackGrant | undefined): Promise<PlaybackMetadata> {
    if (playable.kind === "live") return liveMetadata(playable, grant);
    const token = grant?.token;
    const { playbackId, storageKeys } = playable;
    return {
      playbackId,
      title: playable.title,
      description: playable.description,
      status: "ready",
      duration: playable.duration,
      resolution: playable.resolution,
      aspectRatio: playable.aspectRatio,
      posterUrl: storageKeys.has("thumbnail") ? posterUrl(playbackId, token) : null,
      previewUrl: storageKeys.has("preview_gif") ? previewUrl(playbackId, token) : null,
      playbackUrl: storageKeys.has("hls_playlist") ? masterPlaylistUrl(playbackId, token) : null,
      storyboardUrl: storageKeys.has("storyboard") ? storyboardUrl(playbackId, token) : null,
      createdAt: playable.createdAt,
      chapters: playable.chapters,
      captions: playable.captions.map((track) => ({
        language: track.language,
        label: track.label,
        url: captionsUrl(playbackId, track.language, token),
        default: track.isDefault,
        forced: track.forced,
        kind: track.kind,
      })),
      live: false,
      liveStatus: null,
      liveLatency: null,
      dvrWindowSeconds: null,
      lastSessionEndedAt: null,
      recordingPlaybackId: null,
      recordingToken: null,
      webrtcUrl: null,
    };
  },

  /** The master playlist with each variant pointing back at this API (token carried along). */
  async masterPlaylist(playable: VideoPlayable, token: string | undefined): Promise<string | null> {
    const masterKey = playable.storageKeys.get("hls_playlist");
    if (!masterKey) return null;
    const master = await readPlaylist(playable, masterKey);
    if (master === null) return null;

    const base = playbackBaseUrl(playable.playbackId);
    const query = tokenQuery(token);
    const rewritten = rewritePlaylistUris(master, (uri) =>
      isRenditionPlaylistName(uri) ? `${base}/${uri}${query}` : null,
    );
    return addSubtitleRenditions(
      rewritten,
      playable.captions.map((track) => ({
        language: track.language,
        name: track.label,
        uri: subtitlePlaylistUrl(playable.playbackId, track.language, token),
        default: track.isDefault,
        forced: track.forced,
        kind: track.kind,
      })),
    );
  },

  /**
   * Presigned URL of the caption file when `file` names one of the video's
   * caption tracks by language (`en.vtt` or, for HLS, `en.m3u8`), else null.
   */
  async captionsFileUrl(playable: Playable, file: string, extension: "vtt" | "m3u8"): Promise<string | null> {
    if (playable.kind === "live") return null;
    const track = playable.captions.find(({ language }) => file === `${language}.${extension}`);
    if (!track) return null;
    return objectStorage().signedGetUrl(track.storageKey, extension === "m3u8" ? SEGMENT_URL_TTL_SECONDS : undefined);
  },

  /**
   * The video's transcript with timed segments, or null for a live stream or a video without one (WEB-16).
   * Same audience as the captions: whoever may play the video may read what is said in it.
   */
  async transcript(playable: Playable) {
    if (playable.kind === "live") return null;
    const video = await db.query.videos.findFirst({
      columns: { id: true },
      where: and(eq(videos.playbackId, playable.playbackId), eq(videos.status, "ready"), isNull(videos.deletedAt)),
    });
    return video ? videoTranscript(video.id) : null;
  },

  /** The HLS subtitle media playlist for the caption track named by `file` (`en.m3u8`). */
  async subtitlePlaylist(playable: Playable, file: string): Promise<string | null> {
    if (playable.kind === "live") return null;
    const url = await PlaybackService.captionsFileUrl(playable, file, "m3u8");
    return url ? subtitleMediaPlaylist(url, playable.duration ?? 0) : null;
  },

  /**
   * Whether `playable`'s rendition playlists hold no per-viewer URLs, so a shared cache (the CDN)
   * may keep them: a public video whose segments go through the CDN.
   */
  hasShareablePlaylists(playable: Playable): boolean {
    return playable.policy === "public" && deliversThroughCdn(playable);
  },

  /**
   * A variant playlist. Segments point at the CDN in CDN mode (see `cdnFileUrl`), else
   * they are presigned for `SEGMENT_URL_TTL_SECONDS`. `grant` is the verified token of a signed video.
   */
  async renditionPlaylist(playable: VideoPlayable, name: string, grant?: PlaybackGrant): Promise<string | null> {
    const masterKey = playable.storageKeys.get("hls_playlist");
    if (!masterKey || !isRenditionPlaylistName(name)) return null;
    const dir = directoryOf(masterKey);
    const playlist = await readPlaylist(playable, `${dir}/${name}`);
    if (playlist === null) return null;

    const urls = new Map<string, string>();
    await Promise.all(
      playlistUris(playlist).map(async (uri) => {
        const key = resolvePlaylistKey(dir, uri);
        if (!key) return;
        const file = { uri, key, version: playable.playlistVersion, types: SEGMENT_TYPES };
        urls.set(uri, await deliveredUrl(playable, grant, file));
      }),
    );
    return rewritePlaylistUris(playlist, (uri) => urls.get(uri) ?? null);
  },

  /**
   * Decide whether the CDN origin route may serve a file, and with which cache rules. 404 unless
   * CDN delivery is on, the video is playable, `version` is its current playlist version (a media
   * segment) or `sb-` and its storyboard version (a sprite sheet), and `file` is a plain file name of
   * that kind; `signed` URLs also need the token (or Bunny token) the edge checks.
   */
  async authorizeSegment(request: SegmentRequest): Promise<SegmentAccessResult> {
    const notFound = { ok: false, code: 404, error: "Segment not found" } as const;
    if (!isSegmentAccess(request.access)) return notFound;
    const check = await checkFileCredentials(request.playbackId, request.access, request.credentials);
    if (!check.ok) return check;

    const found = await findPlayable(request.playbackId);
    // Live segments have their own route handling (`LivePlayback.segment`).
    const playable = found?.kind === "video" ? found : null;
    const folder = playable ? originFolder(playable, request.version) : null;
    const contentType = folder ? fileType(request.file, folder.types) : undefined;
    if (!playable || !folder || !contentType) return notFound;
    // A video made private stops being served under its public URLs at once (the CDN must be purged).
    if (request.access === "public" && playable.policy !== "public") return notFound;

    const key = `${folder.dir}/${request.file}`;
    if (check.expiresAt === null) {
      return { ok: true, segment: { key, contentType, cacheControl: IMMUTABLE, cdnCacheControl: null } };
    }
    return {
      ok: true,
      segment: { key, contentType, cacheControl: signedCacheControl(check.expiresAt), cdnCacheControl: IMMUTABLE },
    };
  },

  /** The bytes of a segment the origin may serve (all of it, or one range); see `authorizeSegment`. */
  readSegment(segment: ServableSegment, range: string | undefined): Promise<ObjectStreamResult> {
    return objectStorage().readStream(segment.key, range);
  },

  /** Size and validators of a segment, for HEAD. */
  statSegment(segment: ServableSegment): Promise<ObjectInfo | null> {
    return objectStorage().stat(segment.key);
  },

  /**
   * The storyboard WebVTT with every sprite sheet on the CDN in CDN mode (like segments, see
   * `cdnFileUrl`), else presigned for `SEGMENT_URL_TTL_SECONDS` (a player keeps it for the whole
   * session). Null when the video has no storyboard. Only sheets next to the VTT are rewritten;
   * anything else is left as written.
   */
  async storyboard(playable: Playable, grant?: PlaybackGrant): Promise<string | null> {
    if (playable.kind === "live") return null;
    const key = playable.storageKeys.get("storyboard");
    if (!key) return null;
    const vtt = await objectStorage().readText(key);
    if (vtt === null) return null;

    const dir = directoryOf(key);
    const current = playable.storyboardVersion;
    const version = current === null ? null : `${STORYBOARD_VERSION_PREFIX}${current}`;
    const urls = new Map<string, string>();
    await Promise.all(
      storyboardSheetUris(vtt).map(async (uri) => {
        const sheetKey = resolvePlaylistKey(dir, uri);
        if (!sheetKey) return;
        urls.set(uri, await deliveredUrl(playable, grant, { uri, key: sheetKey, version, types: SHEET_TYPES }));
      }),
    );
    return rewriteStoryboardSheets(vtt, (uri) => urls.get(uri) ?? null);
  },

  /** Presigned URL of a still/preview asset, or null when the video has none. */
  async assetUrl(playable: Playable, type: "thumbnail" | "preview_gif"): Promise<string | null> {
    if (playable.kind === "live") return null;
    const key = playable.storageKeys.get(type);
    return key ? objectStorage().signedGetUrl(key) : null;
  },

  /**
   * Count one view unless `viewerId` already counted for this video in the
   * last 30 minutes. `SET NX EX` makes the claim atomic, so concurrent
   * requests of one viewer count once. Returns whether it was counted.
   * Live streams have no view counts (per-viewer live analytics are out of scope).
   */
  async recordView(playable: Playable, viewerId: string): Promise<boolean> {
    if (playable.kind === "live") return false;
    const key = viewKey(playable.playbackId, viewerId);
    const claimed = await redis.set(key, "1", "EX", VIEW_DEDUPE_WINDOW_SECONDS, "NX");
    if (claimed === null) return false;

    try {
      await db
        .update(videos)
        // A view is not an edit: keep `updatedAt` as it is.
        .set({ views: sql`${videos.views} + 1`, updatedAt: sql`${videos.updatedAt}` })
        .where(eq(videos.playbackId, playable.playbackId));
    } catch (error) {
      // Release the claim so the viewer's next report can still count.
      await redis.del(key);
      throw error;
    }
    return true;
  },
};
