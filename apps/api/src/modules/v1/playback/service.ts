import type { AssetType, PlaybackPolicy } from "@vidcastx/database/schema/video-schema";
import { objectStorage } from "@server/lib/object-storage";

import { and, asc, eq, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { redis } from "@vidcastx/redis";

import { cachedPlayable, cachedPlaylist } from "./cache";
import {
  addSubtitleRenditions,
  isRenditionPlaylistName,
  playlistUris,
  resolvePlaylistKey,
  rewritePlaylistUris,
  subtitleMediaPlaylist,
} from "./playlist";
import { rewriteStoryboardSheets, storyboardSheetUris } from "./storyboard";
import { verifyPlaybackToken } from "./token";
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
  /** Every caption track, oldest first. */
  captions: PlayableCaption[];
  chapters: PlaybackChapter[];
}

/** A caption track as playback serves it; the storage key never leaves the API. */
interface PlayableCaption {
  language: string;
  label: string;
  storageKey: string;
}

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
}

export type PlaybackAccess =
  | { ok: true; playable: Playable; token: string | undefined }
  | { ok: false; code: 401 | 403 | 404; error: string };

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
      assets: { columns: { type: true, storageKey: true, updatedAt: true } },
      captionTracks: {
        columns: { language: true, label: true, storageKey: true },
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
    captions: video.captionTracks,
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

export const PlaybackService = {
  /**
   * Decide whether a request may play `playbackId`: 404 unless the video is
   * ready and not trashed; `signed` videos also need a valid `token`.
   */
  async authorize(playbackId: string, token: string | undefined): Promise<PlaybackAccess> {
    const playable = await findPlayable(playbackId);
    if (!playable) return { ok: false, code: 404, error: "Playback not found" };
    if (playable.policy === "public") return { ok: true, playable, token: undefined };

    if (!token) return { ok: false, code: 401, error: "Playback token required" };
    if (!(await verifyPlaybackToken(token, playbackId))) {
      return { ok: false, code: 403, error: "Invalid or expired playback token" };
    }
    return { ok: true, playable, token };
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
      storyboardUrl: storageKeys.has("storyboard") ? storyboardUrl(playbackId, token) : null,
      createdAt: playable.createdAt,
      chapters: playable.chapters,
      captions: playable.captions.map(({ language, label }) => ({
        language,
        label,
        url: captionsUrl(playbackId, language, token),
      })),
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
    return addSubtitleRenditions(
      rewritten,
      playable.captions.map(({ language, label }) => ({
        language,
        name: label,
        uri: subtitlePlaylistUrl(playable.playbackId, language, token),
      })),
    );
  },

  /**
   * Presigned URL of the caption file when `file` names one of the video's
   * caption tracks by language (`en.vtt` or, for HLS, `en.m3u8`), else null.
   */
  async captionsFileUrl(playable: Playable, file: string, extension: "vtt" | "m3u8"): Promise<string | null> {
    const track = playable.captions.find(({ language }) => file === `${language}.${extension}`);
    if (!track) return null;
    return objectStorage().signedGetUrl(track.storageKey, extension === "m3u8" ? SEGMENT_URL_TTL_SECONDS : undefined);
  },

  /** The HLS subtitle media playlist for the caption track named by `file` (`en.m3u8`). */
  async subtitlePlaylist(playable: Playable, file: string): Promise<string | null> {
    const url = await PlaybackService.captionsFileUrl(playable, file, "m3u8");
    return url ? subtitleMediaPlaylist(url, playable.duration ?? 0) : null;
  },

  /** A variant playlist with every segment presigned for `SEGMENT_URL_TTL_SECONDS`. */
  async renditionPlaylist(playable: Playable, name: string): Promise<string | null> {
    const masterKey = playable.storageKeys.get("hls_playlist");
    if (!masterKey || !isRenditionPlaylistName(name)) return null;
    const dir = directoryOf(masterKey);
    const playlist = await readPlaylist(playable, `${dir}/${name}`);
    if (playlist === null) return null;

    const signed = new Map<string, string>();
    await Promise.all(
      playlistUris(playlist).map(async (uri) => {
        const key = resolvePlaylistKey(dir, uri);
        if (key) signed.set(uri, await objectStorage().signedGetUrl(key, SEGMENT_URL_TTL_SECONDS));
      }),
    );
    return rewritePlaylistUris(playlist, (uri) => signed.get(uri) ?? null);
  },

  /**
   * The storyboard WebVTT with every sprite sheet presigned for
   * `SEGMENT_URL_TTL_SECONDS` (a player keeps it for the whole session).
   * Null when the video has no storyboard. Only sheets next to the VTT are
   * signed; anything else is left as written.
   */
  async storyboard(playable: Playable): Promise<string | null> {
    const key = playable.storageKeys.get("storyboard");
    if (!key) return null;
    const vtt = await objectStorage().readText(key);
    if (vtt === null) return null;

    const dir = directoryOf(key);
    const signed = new Map<string, string>();
    await Promise.all(
      storyboardSheetUris(vtt).map(async (uri) => {
        const sheetKey = resolvePlaylistKey(dir, uri);
        if (sheetKey) signed.set(uri, await objectStorage().signedGetUrl(sheetKey, SEGMENT_URL_TTL_SECONDS));
      }),
    );
    return rewriteStoryboardSheets(vtt, (uri) => signed.get(uri) ?? null);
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
