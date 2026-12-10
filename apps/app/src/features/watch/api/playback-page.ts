import type { PlaybackLoad } from "#app/features/watch/api/playback.functions";
import { loadPlayback } from "#app/features/watch/api/playback.functions";
import { isPlaybackId } from "#app/features/watch/utils/playback-load";

const NOT_FOUND: PlaybackLoad = { ok: false, failure: "not-found" };

/**
 * The route loader of the watch and embed pages: a mangled playback ID (a truncated link) shows
 * "Video not found" instead of failing the server function's validation.
 */
export async function loadPlaybackPage(playbackId: string, token: string | undefined): Promise<PlaybackLoad> {
  if (!isPlaybackId(playbackId)) return NOT_FOUND;
  return loadPlayback({ data: { playbackId, token } });
}
