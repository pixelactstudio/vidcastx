import type { PublicPlaylistLoad } from "#app/features/playlists/api/public-playlist.functions";
import { loadPublicPlaylist } from "#app/features/playlists/api/public-playlist.functions";
import { PLAYLIST_PLAYBACK_ID_PATTERN } from "#app/features/playlists/utils/playlist-order";

/** The route loader of the playlist page and embed: a mangled link shows "not found" instead of failing validation. */
export async function loadPublicPlaylistPage(playbackId: string): Promise<PublicPlaylistLoad> {
  if (!PLAYLIST_PLAYBACK_ID_PATTERN.test(playbackId)) return { ok: false };
  return loadPublicPlaylist({ data: { playbackId } });
}
