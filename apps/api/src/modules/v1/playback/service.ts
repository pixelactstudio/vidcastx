import { createHash } from "node:crypto";
import type { CaptionKind } from "@vidcastx/database/schema/caption-schema";
import type { AudioTrackRole, AudioTrackSource, StaticRenditionName } from "@vidcastx/database/schema/media-schema";
import type { AssetType, PlaybackPolicy } from "@vidcastx/database/schema/video-schema";
import type { ObjectInfo, ObjectStreamResult } from "@vidcastx/storage";
import { videoTranscript } from "@server/ai/read";
import { recordViewAnalytics, recordWatchAnalytics } from "@server/analytics/collect";
import { objectStorage } from "@server/lib/object-storage";
import { liveSettings } from "@server/live/settings";

import { and, asc, eq, inArray, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videoPlaybackIds } from "@vidcastx/database/schema/playback-schema";
import { videoSummaries } from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { redis } from "@vidcastx/redis";

import type { PlaybackAlias } from "./cache";
import type { PlaybackGrant, SegmentCredentials } from "./delivery";
import type { LivePlayable } from "./live";
import type { AudioRendition } from "./playlist";
import type { SegmentAccess } from "./urls";
import { hlsKeyBytes } from "../media/hls-key";
import {
  cachedLivePlayable,
  cachedPlayable,
  cachedPlaybackAlias,
  cachedPlaylist,
  cachedWatchPageDetails,
  peekLivePlayable,
} from "./cache";
import { cdnFileUrl, checkFileCredentials, deliversThroughCdn, IMMUTABLE, signedCacheControl } from "./delivery";
import { isPlaying, liveWebrtcUrl, loadLivePlayable } from "./live";
import { inLiveOrganization } from "./live-organization";
import {
  addAudioRenditions,
  addSubtitleRenditions,
  HLS_KEY_URI,
  isRenditionPlaylistName,
  playlistUris,
  resolvePlaylistKey,
  rewritePlaylistUris,
  subtitleMediaPlaylist,
} from "./playlist";
import { playbackSettings, presignSeconds } from "./settings";
import { rewriteStoryboardSheets, storyboardSheetUris } from "./storyboard";
import { signPlaybackToken, verifyPlaybackGrant } from "./token";
import {
  audioTrackPlaylistUrl,
  captionsUrl,
  downloadUrl,
  hlsKeyUrl,
  masterPlaylistUrl,
  playbackBaseUrl,
  posterUrl,
  previewUrl,
  storyboardUrl,
  subtitlePlaylistUrl,
  tokenQuery,
} from "./urls";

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

/** A ready video, as playback sees it. */
export interface VideoPlayable {
  kind: "video";
  /** The playback ID asked for: the video's own, or one of its extra IDs (MKT-30). */
  playbackId: string;
  /** The video's own (default) playback ID, whichever ID was asked for. */
  videoPlaybackId: string;
  /** The organization that owns the video; its signing keys may sign tokens for it. */
  orgId: string;
  /** The policy of the playback ID asked for. */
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
  videoId: string;
  /** False for an audio-only video. */
  hasVideo: boolean;
  /** Whether the segments are AES-128 encrypted (MKT-04): the key route serves the key. */
  encrypted: boolean;
  /** Audio tracks a player can choose between, in menu order (TX-30, MKT-09). */
  audioTracks: PlayableAudioTrack[];
  /** Ready downloads (MKT-07). */
  downloads: PlayableDownload[];
  /** The source file, while it is kept: stills and animations are rendered from it (API-24). */
  sourceKey: string | null;
  /** The id whose folders hold the media (a replaced video's is its replacement's). */
  storageId: string;
}

/** An audio track as playback serves it; storage keys never leave the API. */
export interface PlayableAudioTrack {
  id: string;
  name: string;
  language: string | null;
  role: AudioTrackRole;
  source: AudioTrackSource;
  /** Null for the track muxed into the renditions. */
  playlistKey: string | null;
  isDefault: boolean;
}

/** A ready download as playback serves it. */
export interface PlayableDownload {
  name: StaticRenditionName;
  storageKey: string;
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
  /** False for an audio-only video. */
  hasVideo: boolean;
  /** Ready downloads (MKT-07). */
  downloads: { name: string; url: string }[];
  /** True for a live stream. */
  live: boolean;
  /** The live stream's status; null for a video. */
  liveStatus: LivePlayable["status"] | null;
  /** The open session's latency (`low`: Low-Latency HLS, so players tune for it); null for a video or while not live. */
  liveLatency: LivePlayable["latency"] | null;
  /** Seconds a viewer can seek back while the stream is live (0: DVR off); null for a video. */
  dvrWindowSeconds: number | null;
  /** ISO time the stream's open session started; null while it is not live, or for a video. */
  startedAt: string | null;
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

/**
 * The version in a video's segment URLs: the playlist's time, then the time the video was last made
 * public (`<ms>p<ms>`), when it was. Digits only, so it never looks like a storyboard's `sb-` version.
 */
export function segmentVersion(playlistUpdatedAt: Date, publishedAt: Date | null): string {
  const base = String(playlistUpdatedAt.getTime());
  return publishedAt ? `${base}p${String(publishedAt.getTime())}` : base;
}

/** A ready video (or one whose first rendition already plays), neither trashed nor taken down, of a live organization for this playback ID, with its asset keys, from the database. */
async function loadPlayable(playbackId: string): Promise<VideoPlayable | null> {
  const video = await db.query.videos.findFirst({
    columns: {
      id: true,
      orgId: true,
      status: true,
      playbackId: true,
      playbackPolicy: true,
      title: true,
      description: true,
      duration: true,
      resolution: true,
      aspectRatio: true,
      createdAt: true,
      publishedAt: true,
      hasVideo: true,
      encrypted: true,
      masterAccessUrl: true,
      sourceDeletedAt: true,
      storageId: true,
    },
    where: and(
      eq(videos.playbackId, playbackId),
      // A long video plays once its first rendition is uploaded, while the rest is still encoded.
      inArray(videos.status, ["ready", "processing"]),
      isNull(videos.deletedAt),
      // A video taken down after an abuse report (MKT-36) stops playing everywhere.
      isNull(videos.takenDownAt),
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
      audioTracks: {
        columns: {
          id: true,
          name: true,
          language: true,
          role: true,
          source: true,
          playlistKey: true,
          isDefault: true,
        },
        where: (track) => eq(track.status, "ready"),
        orderBy: (track) => [asc(track.source), asc(track.position), asc(track.createdAt)],
      },
      staticRenditions: {
        columns: { name: true, storageKey: true },
        where: (rendition) => eq(rendition.status, "ready"),
      },
    },
  });
  if (!video) return null;
  const playlist = video.assets.find((a) => a.type === "hls_playlist");
  if (video.status === "processing" && !playlist) return null;
  const storyboard = video.assets.find((a) => a.type === "storyboard");
  return {
    kind: "video",
    playbackId: video.playbackId,
    videoPlaybackId: video.playbackId,
    orgId: video.orgId,
    policy: video.playbackPolicy,
    storageKeys: new Map(video.assets.map((a) => [a.type, a.storageKey])),
    // The transcoder's report upserts the playlist asset, which moves `updatedAt`. Making the video public
    // again moves `publishedAt`, so a CDN never serves segments it cached before the video went private.
    playlistVersion: playlist ? segmentVersion(playlist.updatedAt, video.publishedAt) : null,
    storyboardVersion: storyboard ? String(storyboard.updatedAt.getTime()) : null,
    title: video.title,
    description: video.description,
    duration: video.duration,
    resolution: video.resolution,
    aspectRatio: video.aspectRatio,
    createdAt: video.createdAt,
    captions: video.captionTracks,
    chapters: video.chapters.map((c) => ({ start: c.timestamp, title: c.title })),
    videoId: video.id,
    hasVideo: video.hasVideo,
    encrypted: video.encrypted,
    audioTracks: video.audioTracks,
    downloads: video.staticRenditions.flatMap((rendition) =>
      rendition.storageKey === null ? [] : [{ name: rendition.name, storageKey: rendition.storageKey }],
    ),
    sourceKey: video.sourceDeletedAt ? null : video.masterAccessUrl,
    storageId: video.storageId ?? video.id,
  };
}

/** The video an extra playback ID plays (by the video's own playback ID) and its policy, unless revoked. */
async function loadPlaybackAlias(playbackId: string): Promise<PlaybackAlias | null> {
  const [alias] = await db
    .select({ videoPlaybackId: videos.playbackId, policy: videoPlaybackIds.policy })
    .from(videoPlaybackIds)
    .innerJoin(videos, eq(videos.id, videoPlaybackIds.videoId))
    .where(and(eq(videoPlaybackIds.id, playbackId), isNull(videoPlaybackIds.revokedAt)))
    .limit(1);
  return alias ?? null;
}

/**
 * What an extra playback ID (MKT-30) plays, its video's own playback ID and its policy (cached), or
 * null for any other ID, a revoked one included.
 */
export function findPlaybackAlias(playbackId: string): Promise<PlaybackAlias | null> {
  return cachedPlaybackAlias(playbackId, loadPlaybackAlias);
}

/**
 * The video or live stream behind `playbackId`, cached in Redis (see
 * `cache.ts`). Live streams only resolve while live streaming is on; a cached
 * live lookup is checked first so a live viewer never queries the videos.
 * An extra playback ID (MKT-30) plays its video's lookup under its own ID and policy, so every
 * change to the video reaches it through the video's own cache entry.
 */
async function findPlayable(playbackId: string): Promise<Playable | null> {
  if (liveSettings.enabled) {
    const live = await peekLivePlayable(playbackId);
    if (live) return live;
  }
  const alias = await findPlaybackAlias(playbackId);
  if (alias) {
    const base = await cachedPlayable(alias.videoPlaybackId, loadPlayable);
    return base ? { ...base, playbackId, policy: alias.policy } : null;
  }
  const video = await cachedPlayable(playbackId, loadPlayable);
  if (video || !liveSettings.enabled) return video;
  return cachedLivePlayable(playbackId, loadLivePlayable);
}

/**
 * The audio muxed into the renditions, for a video transcoded before its
 * source tracks were recorded: an uploaded track is offered next to it.
 */
const MUXED_AUDIO: PlayableAudioTrack = {
  id: "",
  name: "Original",
  language: null,
  role: "main",
  source: "source",
  playlistKey: null,
  isDefault: false,
};

/** The audio renditions the master playlist offers: every ready track, uploaded ones on this API's route. */
function audioRenditions(playable: VideoPlayable, token: string | undefined): AudioRendition[] {
  const base = playbackBaseUrl(playable.playbackId);
  const query = tokenQuery(token);
  const hasSourceTrack = playable.audioTracks.some((track) => track.source === "source");
  const tracks = hasSourceTrack ? playable.audioTracks : [MUXED_AUDIO, ...playable.audioTracks];
  const anyDefault = tracks.some((track) => track.isDefault);
  return tracks.map((track, index) => {
    let uri: string | null = null;
    if (track.playlistKey !== null) {
      uri =
        track.source === "upload"
          ? audioTrackPlaylistUrl(playable.playbackId, track.id, token)
          : `${base}/${track.playlistKey.slice(track.playlistKey.lastIndexOf("/") + 1)}${query}`;
    }
    return {
      name: track.name,
      language: track.language,
      uri,
      default: anyDefault ? track.isDefault : index === 0,
      describesVideo: track.role === "description",
    };
  });
}

/** A file name from a video title: no path separators, quotes or control characters, at most 100 characters. */
export function downloadTitle(title: string): string {
  const safe = title
    // oxlint-disable-next-line no-control-regex -- control characters are what this strips
    .replaceAll(/[\\/:*?"<>|\u0000-\u001F]/g, " ")
    .trim()
    .slice(0, 100);
  return safe === "" ? "video" : safe;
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

/** Who is asking, as far as the API can tell: the client address and its user agent. */
export interface PlaybackClient {
  ip: string;
  userAgent: string;
  /** The viewer's country, when a trusted proxy names it. */
  country?: string | null;
}

/** A short, non-reversible tag for a client value, so Redis keys never hold addresses. */
function clientTag(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("base64url").slice(0, 22);
}

/** Set when this address loads the video (metadata or master playlist); a view needs it. */
function watchedKey(playbackId: string, client: PlaybackClient): string {
  return `playback:watched:${playbackId}:${clientTag(client.ip)}`;
}

/** One view per address and browser per window, however many viewer IDs it makes up. */
function clientViewKey(playbackId: string, client: PlaybackClient): string {
  return `playback:view-client:${playbackId}:${clientTag(client.ip, client.userAgent)}`;
}

/** How long loading a video lets its viewer report a view: a long page visit before pressing play. */
const WATCHED_SECONDS = 6 * 60 * 60;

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
  return stable ?? (await objectStorage().signedGetUrl(file.key, presignSeconds(grant)));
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
    hasVideo: true,
    downloads: [],
    live: true,
    liveStatus: live.status,
    liveLatency: isPlaying(live) ? live.latency : null,
    dvrWindowSeconds: live.dvrWindowSeconds,
    startedAt: live.sessionStartedAt?.toISOString() ?? null,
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
   * What only the watch page shows of a video: its view count, tags and AI summary. Looked up by
   * the video's own playback ID; the caller checks that the viewer may play it and that the page is on.
   */
  async watchPageDetails(videoPlaybackId: string) {
    return cachedWatchPageDetails(videoPlaybackId, async () => {
      const [row] = await db
        .select({
          views: videos.views,
          tags: videos.tags,
          medium: videoSummaries.mediumSummary,
          short: videoSummaries.shortSummary,
        })
        .from(videos)
        .leftJoin(videoSummaries, eq(videoSummaries.videoId, videos.id))
        .where(eq(videos.playbackId, videoPlaybackId))
        .limit(1);
      return { views: row?.views ?? 0, tags: row?.tags ?? [], summary: row?.medium ?? row?.short ?? null };
    });
  },

  /**
   * Decide whether a request may play `playbackId`: 404 unless the video is
   * ready and not trashed (or a live stream, with live on); `signed` ones also need a valid `token`.
   */
  async authorize(playbackId: string, token: string | undefined): Promise<PlaybackAccess> {
    const playable = await findPlayable(playbackId);
    if (!playable) return { ok: false, code: 404, error: "Playback not found" };
    if (playable.policy === "public") return { ok: true, playable, token: undefined, grant: undefined };

    if (!token) return { ok: false, code: 401, error: "Playback token required" };
    const verified = await verifyPlaybackGrant(token, playable);
    if (!verified) return { ok: false, code: 403, error: "Invalid or expired playback token" };
    return { ok: true, playable, token, grant: { token, ...verified } };
  },

  /**
   * Why a video the caller may watch has nothing to play yet, or null: for a playback ID `authorize`
   * answers 404 to. Only a public video, or a signed one with a valid `token`, is named; every other
   * case (private, trashed, taken down, a draft, unknown) stays the same 404.
   */
  async notPlayable(playbackId: string, token: string | undefined): Promise<"not_ready" | "failed" | null> {
    const alias = await findPlaybackAlias(playbackId);
    const [video] = await db
      .select({ orgId: videos.orgId, status: videos.status, policy: videos.playbackPolicy })
      .from(videos)
      .where(
        and(
          eq(videos.playbackId, alias?.videoPlaybackId ?? playbackId),
          inArray(videos.status, ["uploaded", "queued", "dispatched", "processing", "failed"]),
          isNull(videos.deletedAt),
          isNull(videos.takenDownAt),
          isNull(videos.replacesVideoId),
          inLiveOrganization(videos.orgId),
        ),
      )
      .limit(1);
    if (!video) return null;
    const mayWatch =
      (alias?.policy ?? video.policy) === "public" ||
      (token !== undefined && (await verifyPlaybackGrant(token, { playbackId, orgId: video.orgId })) !== null);
    if (!mayWatch) return null;
    return video.status === "failed" ? "failed" : "not_ready";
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
      hasVideo: playable.hasVideo,
      downloads: playable.downloads.map((download) => ({
        name: download.name,
        url: downloadUrl(playbackId, download.name, token),
      })),
      live: false,
      liveStatus: null,
      liveLatency: null,
      dvrWindowSeconds: null,
      startedAt: null,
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
    const withSubtitles = addSubtitleRenditions(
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
    return addAudioRenditions(withSubtitles, audioRenditions(playable, token));
  },

  /**
   * Presigned URL of the caption file when `file` names one of the video's
   * caption tracks by language (`en.vtt` or, for HLS, `en.m3u8`), else null.
   */
  async captionsFileUrl(
    playable: Playable,
    file: string,
    extension: "vtt" | "m3u8",
    grant?: PlaybackGrant,
  ): Promise<string | null> {
    if (playable.kind === "live") return null;
    const track = playable.captions.find(({ language }) => file === `${language}.${extension}`);
    if (!track) return null;
    return objectStorage().signedGetUrl(track.storageKey, presignSeconds(grant));
  },

  /**
   * The video's transcript with timed segments, or null for a live stream or a video without one (WEB-16).
   * Same audience as the captions: whoever may play the video may read what is said in it.
   */
  async transcript(playable: Playable) {
    if (playable.kind === "live") return null;
    const video = await db.query.videos.findFirst({
      columns: { id: true },
      where: and(eq(videos.playbackId, playable.videoPlaybackId), eq(videos.status, "ready"), isNull(videos.deletedAt)),
    });
    return video ? videoTranscript(video.id) : null;
  },

  /** The HLS subtitle media playlist for the caption track named by `file` (`en.m3u8`). */
  async subtitlePlaylist(playable: Playable, file: string, grant?: PlaybackGrant): Promise<string | null> {
    if (playable.kind === "live") return null;
    const url = await PlaybackService.captionsFileUrl(playable, file, "m3u8", grant);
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
   * they are presigned for `presignSeconds` (never past a signed video's token). `grant` is the verified token of a signed video.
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
        if (uri === HLS_KEY_URI) {
          urls.set(uri, hlsKeyUrl(playable.playbackId, grant?.token));
          return;
        }
        const key = resolvePlaylistKey(dir, uri);
        if (!key) return;
        const file = { uri, key, version: playable.playlistVersion, types: SEGMENT_TYPES };
        urls.set(uri, await deliveredUrl(playable, grant, file));
      }),
    );
    return rewritePlaylistUris(playlist, (uri) => urls.get(uri) ?? null);
  },

  /**
   * The media playlist of an uploaded audio track (MKT-09), named
   * `<trackId>.m3u8`, with its segments presigned like a rendition's.
   */
  async uploadedAudioPlaylist(playable: VideoPlayable, file: string, grant?: PlaybackGrant): Promise<string | null> {
    const track = playable.audioTracks.find(
      (entry) => entry.source === "upload" && entry.playlistKey !== null && file === `${entry.id}.m3u8`,
    );
    if (!track?.playlistKey) return null;
    const dir = directoryOf(track.playlistKey);
    const playlist = await objectStorage().readText(track.playlistKey);
    if (playlist === null) return null;
    const urls = new Map<string, string>();
    await Promise.all(
      playlistUris(playlist).map(async (uri) => {
        const key = resolvePlaylistKey(dir, uri);
        if (key) urls.set(uri, await objectStorage().signedGetUrl(key, presignSeconds(grant)));
      }),
    );
    return rewritePlaylistUris(playlist, (uri) => urls.get(uri) ?? null);
  },

  /** The 16-byte AES-128 key of an encrypted video, or null when it has none (MKT-04). */
  async hlsKey(playable: VideoPlayable): Promise<Uint8Array | null> {
    return playable.encrypted ? hlsKeyBytes(playable.videoId) : null;
  },

  /**
   * A presigned URL that downloads one of the video's files (MKT-07),
   * saved as the video's title; null when it has no such download ready.
   */
  async downloadUrl(playable: VideoPlayable, name: string, grant?: PlaybackGrant): Promise<string | null> {
    const download = playable.downloads.find((entry) => entry.name === name);
    if (!download) return null;
    const extension = name.slice(name.lastIndexOf("."));
    return objectStorage().signedGetUrl(
      download.storageKey,
      presignSeconds(grant),
      `${downloadTitle(playable.title)}${extension}`,
    );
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
    const found = await findPlayable(request.playbackId);
    // Live segments have their own route handling (`LivePlayback.segment`).
    const playable = found?.kind === "video" ? found : null;
    if (!playable) return notFound;
    const check = await checkFileCredentials(playable, request.access, request.credentials);
    if (!check.ok) return check;

    const folder = originFolder(playable, request.version);
    const contentType = folder ? fileType(request.file, folder.types) : undefined;
    if (!folder || !contentType) return notFound;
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
   * `cdnFileUrl`), else presigned for `presignSeconds` (never past a signed video's token) (a player keeps it for the whole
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

  /** Note that `client` loaded this video, which lets it report a view for a while. */
  async noteWatched(playable: Playable, client: PlaybackClient): Promise<void> {
    if (playable.kind === "live") return;
    await redis.set(watchedKey(playable.playbackId, client), "1", "EX", WATCHED_SECONDS);
  },

  /**
   * Count one view, unless:
   * - `client`'s address has not loaded the video (metadata or master
   *   playlist) in the last hours, so a script posting views alone counts
   *   nothing;
   * - `viewerId` already counted for this video within the view window
   *   (`PLAYBACK_VIEW_DEDUPE_SECONDS`);
   * - the same address and user agent already counted within it, so
   *   rotating viewer IDs does not count again.
   * `SET NX EX` makes each claim atomic, so concurrent requests count once.
   * Returns whether it was counted. Live streams have no view counts.
   */
  async recordView(playable: Playable, viewerId: string, client: PlaybackClient, referrer?: string): Promise<boolean> {
    if (playable.kind === "live") return false;
    if ((await redis.exists(watchedKey(playable.playbackId, client))) === 0) return false;
    const window = playbackSettings.viewDedupeSeconds;
    const key = viewKey(playable.playbackId, viewerId);
    if ((await redis.set(key, "1", "EX", window, "NX")) === null) return false;
    const clientKey = clientViewKey(playable.playbackId, client);
    if ((await redis.set(clientKey, "1", "EX", window, "NX")) === null) return false;

    try {
      await db
        .update(videos)
        // A view is not an edit: keep `updatedAt` as it is.
        .set({ views: sql`${videos.views} + 1`, updatedAt: sql`${videos.updatedAt}` })
        .where(eq(videos.playbackId, playable.videoPlaybackId));
    } catch (error) {
      // Release the claims so the viewer's next report can still count.
      await redis.del(key, clientKey);
      throw error;
    }
    await recordViewAnalytics(playable.videoPlaybackId, viewerId, {
      userAgent: client.userAgent,
      referrer,
      country: client.country,
    });
    return true;
  },

  /** Adds a player's watch-time report to the video's analytics (MKT-01); live streams have none. */
  async recordWatch(
    playable: Playable,
    report: {
      viewerId: string;
      seconds: number;
      ended?: boolean | undefined;
      position?: number | undefined;
      referrer?: string | undefined;
    },
    client: PlaybackClient,
  ): Promise<boolean> {
    if (playable.kind === "live") return false;
    return recordWatchAnalytics(
      playable.videoPlaybackId,
      report,
      { userAgent: client.userAgent, referrer: report.referrer },
      { completionWindowSeconds: playbackSettings.viewDedupeSeconds, duration: playable.duration },
    );
  },
};
