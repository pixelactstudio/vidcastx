import type { AssetType, PlaybackPolicy } from "@vidcastx/database/schema/video-schema";
import type { ObjectInfo, ObjectStreamResult } from "@vidcastx/storage";
import { objectStorage } from "@server/lib/object-storage";

import { and, asc, eq, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { redis } from "@vidcastx/redis";

import type { CdnDelivery, DeliveryConfig } from "./delivery";
import type { SegmentAccess } from "./urls";
import { bunnyTokenQuery, verifyBunnyToken } from "./bunny-token";
import { cachedPlayable, cachedPlaylist } from "./cache";
import { deliveryConfig } from "./delivery";
import {
  addSubtitleRendition,
  isRenditionPlaylistName,
  playlistUris,
  resolvePlaylistKey,
  rewritePlaylistUris,
  subtitleMediaPlaylist,
} from "./playlist";
import { playbackTokenExpiry } from "./token";
import {
  captionsUrl,
  masterPlaylistUrl,
  playbackBaseUrl,
  posterUrl,
  previewUrl,
  segmentPath,
  segmentsPathPrefix,
  subtitlePlaylistUrl,
  tokenQuery,
} from "./urls";

/**
 * Lifetime of presigned segment URLs. A VOD player fetches a media playlist
 * once and then requests its segments for the whole viewing session, so the
 * URLs must outlive a typical watch (pauses included) but no more.
 */
export const SEGMENT_URL_TTL_SECONDS = 2 * 60 * 60;

/** Segment files the CDN origin serves, by extension, with their content type. */
const SEGMENT_TYPES: Record<string, string> = {
  ts: "video/mp2t",
  m4s: "video/iso.segment",
  mp4: "video/mp4",
  aac: "audio/aac",
  m4a: "audio/mp4",
};

/** A plain segment file name the CDN origin will serve (never a path, never a playlist). */
const SEGMENT_FILE = /^[\w-]+\.(ts|m4s|mp4|aac|m4a)$/;

/** A viewer is counted once per video within this window. */
export const VIEW_DEDUPE_WINDOW_SECONDS = 30 * 60;

export interface Playable {
  playbackId: string;
  policy: PlaybackPolicy;
  storageKeys: Map<AssetType, string>;
  /** Changes whenever the transcoder writes the playlists again; null without playlists. */
  playlistVersion: string | null;
  title: string;
  description: string | null;
  duration: number | null;
  resolution: string | null;
  aspectRatio: string | null;
  createdAt: Date;
  /** The caption track, when the AI pipeline produced one. */
  captions: { language: string; label: string } | null;
  chapters: PlaybackChapter[];
}

/** One chapter marker on the watch page. Filled in by the AI phase. */
export interface PlaybackChapter {
  /** Start time in seconds. */
  start: number;
  title: string;
}

/** One caption track a player can offer. Filled in by the AI phase. */
export interface PlaybackCaption {
  language: string;
  label: string;
  /** WebVTT file URL. */
  url: string;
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
  createdAt: Date;
  chapters: PlaybackChapter[];
  captions: PlaybackCaption[];
}

/** A verified playback token and when it expires. */
export interface PlaybackGrant {
  token: string;
  expiresAt: Date;
}

export type PlaybackAccess =
  | { ok: true; playable: Playable; token: string | undefined; grant: PlaybackGrant | undefined }
  | { ok: false; code: 401 | 403 | 404; error: string };

/** What a segment request carries in its query: a playback token, or Bunny's token parameters. */
export interface SegmentCredentials {
  token: string | undefined;
  expires: string | undefined;
  tokenPath: string | undefined;
}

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

/** A year: segments never change under their URL (the URL carries the playlist version). */
const IMMUTABLE = "public, max-age=31536000, immutable";

/** A ready, non-trashed video for this playback ID, with its asset keys, from the database. */
async function loadPlayable(playbackId: string): Promise<Playable | null> {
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
    where: and(eq(videos.playbackId, playbackId), eq(videos.status, "ready"), isNull(videos.deletedAt)),
    with: {
      assets: { columns: { type: true, storageKey: true, language: true, label: true, updatedAt: true } },
      chapters: {
        columns: { timestamp: true, title: true },
        where: (chapter) => isNull(chapter.deletedAt),
        orderBy: (chapter) => [asc(chapter.timestamp)],
      },
    },
  });
  if (!video) return null;
  const captions = video.assets.find((a) => a.type === "captions");
  const playlist = video.assets.find((a) => a.type === "hls_playlist");
  return {
    playbackId: video.playbackId,
    policy: video.playbackPolicy,
    storageKeys: new Map(video.assets.map((a) => [a.type, a.storageKey])),
    // The transcoder's report upserts the playlist asset, which moves `updatedAt`.
    playlistVersion: playlist ? String(playlist.updatedAt.getTime()) : null,
    title: video.title,
    description: video.description,
    duration: video.duration,
    resolution: video.resolution,
    aspectRatio: video.aspectRatio,
    createdAt: video.createdAt,
    captions: captions ? { language: captions.language ?? "en", label: captions.label ?? "Captions" } : null,
    chapters: video.chapters.map((c) => ({ start: c.timestamp, title: c.title })),
  };
}

/** `loadPlayable`, cached in Redis for a short while (see `cache.ts`). */
function findPlayable(playbackId: string): Promise<Playable | null> {
  return cachedPlayable(playbackId, loadPlayable);
}

/** A playlist file of `playable`, cached by key and playlist version. */
function readPlaylist(playable: Playable, key: string): Promise<string | null> {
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

/**
 * Whether `playable`'s segments go through the CDN. Public videos always do in CDN mode. Signed
 * videos only when the CDN checks tokens at the edge: without that check a cached segment would
 * be served to anyone, so they keep presigned URLs.
 */
function servesSegmentsFromCdn(config: DeliveryConfig, playable: Playable): boolean {
  if (config.mode !== "cdn") return false;
  return playable.policy === "public" || config.edgeAuth.kind !== "none";
}

/**
 * The query that admits a viewer to a signed segment until the token expires: the playback token
 * itself, or a Bunny token that expires with it and covers only this video's signed segments.
 */
function signedSegmentQuery(config: DeliveryConfig, playbackId: string, grant: PlaybackGrant): string {
  if (config.mode === "cdn" && config.edgeAuth.kind === "bunny") {
    const expires = Math.floor(grant.expiresAt.getTime() / 1000);
    return `?${bunnyTokenQuery(config.edgeAuth.tokenKey, segmentsPathPrefix(playbackId, "signed"), expires)}`;
  }
  return tokenQuery(grant.token);
}

/**
 * The stable CDN URL of a segment `uri` of `playable`, or null when the URI is not a plain segment
 * file (it is then presigned like before).
 */
function cdnSegmentUrl(
  config: CdnDelivery,
  playable: Playable,
  grant: PlaybackGrant | undefined,
  uri: string,
): string | null {
  const version = playable.playlistVersion;
  if (version === null || !SEGMENT_FILE.test(uri)) return null;
  if (playable.policy === "public") {
    return `${config.cdnUrl}${segmentPath(playable.playbackId, "public", version, uri)}`;
  }
  if (!grant) return null;
  const path = segmentPath(playable.playbackId, "signed", version, uri);
  return `${config.cdnUrl}${path}${signedSegmentQuery(config, playable.playbackId, grant)}`;
}

/** Whether the credentials admit a viewer to `playbackId`'s signed segments; the failure otherwise. */
async function checkSegmentCredentials(
  config: CdnDelivery,
  playbackId: string,
  credentials: SegmentCredentials,
): Promise<{ ok: true; expiresAt: Date } | { ok: false; code: 401 | 403; error: string }> {
  if (!credentials.token) return { ok: false, code: 401, error: "Playback token required" };
  if (config.edgeAuth.kind === "bunny") {
    const expires = Number(credentials.expires);
    const valid = verifyBunnyToken(
      config.edgeAuth.tokenKey,
      { token: credentials.token, expires, tokenPath: credentials.tokenPath ?? "" },
      segmentsPathPrefix(playbackId, "signed"),
    );
    return valid
      ? { ok: true, expiresAt: new Date(expires * 1000) }
      : { ok: false, code: 403, error: "Invalid or expired playback token" };
  }
  const expiresAt = await playbackTokenExpiry(credentials.token, playbackId);
  return expiresAt ? { ok: true, expiresAt } : { ok: false, code: 403, error: "Invalid or expired playback token" };
}

/** Browser cache rules of a signed segment: private, and never past the token's expiry. */
function signedSegmentCacheControl(expiresAt: Date, now = new Date()): string {
  const seconds = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
  return `private, max-age=${String(seconds)}`;
}

function isSegmentAccess(value: string): value is SegmentAccess {
  return value === "public" || value === "signed";
}

export const PlaybackService = {
  /**
   * Decide whether a request may play `playbackId`: 404 unless the video is
   * ready and not trashed; `signed` videos also need a valid `token`.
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

  /** The public watch/embed metadata; every URL carries `token` for a `signed` video. */
  metadata(playable: Playable, token: string | undefined): PlaybackMetadata {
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
      createdAt: playable.createdAt,
      chapters: playable.chapters,
      captions: playable.captions
        ? [{ ...playable.captions, url: captionsUrl(playbackId, playable.captions.language, token) }]
        : [],
    };
  },

  /** The master playlist with each variant pointing back at this API (token carried along). */
  async masterPlaylist(playable: Playable, token: string | undefined): Promise<string | null> {
    const masterKey = playable.storageKeys.get("hls_playlist");
    if (!masterKey) return null;
    const master = await readPlaylist(playable, masterKey);
    if (master === null) return null;

    const base = playbackBaseUrl(playable.playbackId);
    const query = tokenQuery(token);
    const rewritten = rewritePlaylistUris(master, (uri) =>
      isRenditionPlaylistName(uri) ? `${base}/${uri}${query}` : null,
    );
    if (!playable.captions) return rewritten;
    return addSubtitleRendition(rewritten, {
      language: playable.captions.language,
      name: playable.captions.label,
      uri: subtitlePlaylistUrl(playable.playbackId, playable.captions.language, token),
    });
  },

  /**
   * Presigned URL of the caption file when `file` names the video's caption
   * track (`en.vtt` or, for HLS, `en.m3u8`), else null.
   */
  async captionsFileUrl(playable: Playable, file: string, extension: "vtt" | "m3u8"): Promise<string | null> {
    const key = playable.storageKeys.get("captions");
    if (!key || !playable.captions || file !== `${playable.captions.language}.${extension}`) return null;
    return objectStorage().signedGetUrl(key, extension === "m3u8" ? SEGMENT_URL_TTL_SECONDS : undefined);
  },

  /** The HLS subtitle media playlist for the caption track named by `file` (`en.m3u8`). */
  async subtitlePlaylist(playable: Playable, file: string): Promise<string | null> {
    const url = await PlaybackService.captionsFileUrl(playable, file, "m3u8");
    return url ? subtitleMediaPlaylist(url, playable.duration ?? 0) : null;
  },

  /**
   * Whether `playable`'s rendition playlists hold no per-viewer URLs, so a shared cache (the CDN)
   * may keep them: a public video whose segments go through the CDN.
   */
  hasShareablePlaylists(playable: Playable): boolean {
    return playable.policy === "public" && servesSegmentsFromCdn(deliveryConfig(), playable);
  },

  /**
   * A variant playlist. Segments point at the CDN in CDN mode (see `servesSegmentsFromCdn`), else
   * they are presigned for `SEGMENT_URL_TTL_SECONDS`. `grant` is the verified token of a signed video.
   */
  async renditionPlaylist(playable: Playable, name: string, grant?: PlaybackGrant): Promise<string | null> {
    const masterKey = playable.storageKeys.get("hls_playlist");
    if (!masterKey || !isRenditionPlaylistName(name)) return null;
    const dir = directoryOf(masterKey);
    const playlist = await readPlaylist(playable, `${dir}/${name}`);
    if (playlist === null) return null;

    const config = deliveryConfig();
    const cdn = config.mode === "cdn" && servesSegmentsFromCdn(config, playable) ? config : null;
    const urls = new Map<string, string>();
    await Promise.all(
      playlistUris(playlist).map(async (uri) => {
        const key = resolvePlaylistKey(dir, uri);
        if (!key) return;
        const stable = cdn ? cdnSegmentUrl(cdn, playable, grant, uri) : null;
        urls.set(uri, stable ?? (await objectStorage().signedGetUrl(key, SEGMENT_URL_TTL_SECONDS)));
      }),
    );
    return rewritePlaylistUris(playlist, (uri) => urls.get(uri) ?? null);
  },

  /**
   * Decide whether the CDN origin route may serve a segment, and with which cache rules. 404 unless
   * CDN delivery is on, the video is playable, `version` is its current playlist version and `file`
   * is a plain segment name; `signed` URLs also need the token (or Bunny token) the edge checks.
   */
  async authorizeSegment(request: SegmentRequest): Promise<SegmentAccessResult> {
    const notFound = { ok: false, code: 404, error: "Segment not found" } as const;
    const config = deliveryConfig();
    const match = SEGMENT_FILE.exec(request.file);
    const type = match?.[1] ? SEGMENT_TYPES[match[1]] : undefined;
    if (config.mode !== "cdn" || !isSegmentAccess(request.access) || !type) return notFound;

    const playable = await findPlayable(request.playbackId);
    const masterKey = playable?.storageKeys.get("hls_playlist");
    if (!playable || !masterKey || playable.playlistVersion !== request.version) return notFound;
    const key = `${directoryOf(masterKey)}/${request.file}`;

    if (request.access === "public") {
      // A video made private stops being served under its public URLs at once (the CDN must be purged).
      if (playable.policy !== "public") return notFound;
      return { ok: true, segment: { key, contentType: type, cacheControl: IMMUTABLE, cdnCacheControl: null } };
    }

    if (config.edgeAuth.kind === "none") return notFound;
    const check = await checkSegmentCredentials(config, request.playbackId, request.credentials);
    if (!check.ok) return check;
    return {
      ok: true,
      segment: {
        key,
        contentType: type,
        cacheControl: signedSegmentCacheControl(check.expiresAt),
        cdnCacheControl: IMMUTABLE,
      },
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

  /** Presigned URL of a still/preview asset, or null when the video has none. */
  async assetUrl(playable: Playable, type: "thumbnail" | "preview_gif"): Promise<string | null> {
    const key = playable.storageKeys.get(type);
    return key ? objectStorage().signedGetUrl(key) : null;
  },

  /**
   * Count one view unless `viewerId` already counted for this video in the
   * last 30 minutes. `SET NX EX` makes the claim atomic, so concurrent
   * requests of one viewer count once. Returns whether it was counted.
   */
  async recordView(playable: Playable, viewerId: string): Promise<boolean> {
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
