import type { AssetType, PlaybackPolicy } from "@vidcastx/database/schema/video-schema";
import { objectStorage } from "@server/lib/object-storage";

import { and, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

import { isRenditionPlaylistName, playlistUris, resolvePlaylistKey, rewritePlaylistUris } from "./playlist";
import { verifyPlaybackToken } from "./token";
import { playbackBaseUrl } from "./urls";

/**
 * Lifetime of presigned segment URLs. A VOD player fetches a media playlist
 * once and then requests its segments for the whole viewing session, so the
 * URLs must outlive a typical watch (pauses included) but no more.
 */
export const SEGMENT_URL_TTL_SECONDS = 2 * 60 * 60;

export interface Playable {
  playbackId: string;
  policy: PlaybackPolicy;
  storageKeys: Map<AssetType, string>;
}

export type PlaybackAccess =
  { ok: true; playable: Playable; token: string | undefined } | { ok: false; code: 401 | 403 | 404; error: string };

/** A ready, non-trashed video for this playback ID, with its asset keys. */
async function findPlayable(playbackId: string): Promise<Playable | null> {
  const video = await db.query.videos.findFirst({
    columns: { playbackId: true, playbackPolicy: true },
    where: and(eq(videos.playbackId, playbackId), eq(videos.status, "ready"), isNull(videos.deletedAt)),
    with: { assets: { columns: { type: true, storageKey: true } } },
  });
  if (!video) return null;
  return {
    playbackId: video.playbackId,
    policy: video.playbackPolicy,
    storageKeys: new Map(video.assets.map((a) => [a.type, a.storageKey])),
  };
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

  /** The master playlist with each variant pointing back at this API (token carried along). */
  async masterPlaylist(playable: Playable, token: string | undefined): Promise<string | null> {
    const masterKey = playable.storageKeys.get("hls_playlist");
    if (!masterKey) return null;
    const master = await objectStorage().readText(masterKey);
    if (master === null) return null;

    const base = playbackBaseUrl(playable.playbackId);
    const query = token ? `?token=${encodeURIComponent(token)}` : "";
    return rewritePlaylistUris(master, (uri) => (isRenditionPlaylistName(uri) ? `${base}/${uri}${query}` : null));
  },

  /** A variant playlist with every segment presigned for `SEGMENT_URL_TTL_SECONDS`. */
  async renditionPlaylist(playable: Playable, name: string): Promise<string | null> {
    const masterKey = playable.storageKeys.get("hls_playlist");
    if (!masterKey || !isRenditionPlaylistName(name)) return null;
    const dir = directoryOf(masterKey);
    const playlist = await objectStorage().readText(`${dir}/${name}`);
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

  /** Presigned URL of a still/preview asset, or null when the video has none. */
  async assetUrl(playable: Playable, type: "thumbnail" | "preview_gif"): Promise<string | null> {
    const key = playable.storageKeys.get(type);
    return key ? objectStorage().signedGetUrl(key) : null;
  },
};
