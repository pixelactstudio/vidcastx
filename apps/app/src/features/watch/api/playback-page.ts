import type { ViewerPage } from "#app/features/watch/api/playback.functions";
import { loadViewerPage } from "#app/features/watch/api/playback.functions";
import { isPlaybackId } from "#app/features/watch/utils/playback-load";

/**
 * The route loader of the watch and embed pages: a mangled playback ID (a truncated link) shows
 * "Video not found" instead of failing the server function's validation.
 */
export async function loadPlaybackPage(playbackId: string, token: string | undefined): Promise<ViewerPage> {
  if (!isPlaybackId(playbackId))
    return { playbackId, load: { ok: false, failure: "not-found" }, settings: null, token };
  return loadViewerPage({ data: { playbackId, token } });
}
