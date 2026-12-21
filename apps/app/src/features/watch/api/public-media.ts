import { ApiError, unwrap } from "#app/lib/api-error";
import { publicApi } from "#app/lib/public-api";
import { parseStoryboard } from "#app/lib/storyboard";

/** The transcript, or null when the video has none (404). */
export async function fetchTranscript(playbackId: string, token: string | undefined) {
  try {
    return unwrap(await publicApi.api.v1.playback({ playbackId }).transcript.get({ query: token ? { token } : {} }));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** The preview frames of a video, for its chapter pictures. */
export async function fetchStoryboard(playbackId: string, token: string | undefined) {
  const playback = publicApi.api.v1.playback({ playbackId });
  return parseStoryboard(unwrap(await playback["storyboard.vtt"].get({ query: token ? { token } : {} })));
}
