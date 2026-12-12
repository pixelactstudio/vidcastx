import { unwrap } from "#app/lib/api-error";
import { publicApi } from "#app/lib/public-api";

/**
 * Trades a protected video's password for a playback token, straight from the browser: the
 * endpoint is public and rate limited per address. Rejects with an `ApiError` (403 for a wrong
 * password, 429 after too many tries).
 */
export async function unlockPlayback(playbackId: string, password: string): Promise<string> {
  const { token } = unwrap(await publicApi.api.v1.playback({ playbackId }).unlock.post({ password }));
  return token;
}
