export type PlayerEngine = "native" | "hlsjs" | "unsupported";

/** The MIME type browsers report when they can play HLS themselves (Safari, iOS). */
export const HLS_MIME_TYPE = "application/vnd.apple.mpegurl";

/**
 * Picks how to play an HLS stream: the browser's own player when it has one
 * (Safari, iOS), hls.js (Media Source Extensions) elsewhere.
 */
export function selectPlayerEngine(support: { nativeHls: boolean; hlsJsSupported: boolean }): PlayerEngine {
  if (support.nativeHls) return "native";
  return support.hlsJsSupported ? "hlsjs" : "unsupported";
}

/**
 * Adds a playback token to a playback URL. Signed (private) videos need
 * `?token=` on the master playlist; the API carries it into the playlists it
 * hands out. Public videos pass `null` and the URL is returned unchanged.
 */
export function withPlaybackToken(url: string, token: string | null): string {
  if (!token) return url;
  const parsed = new URL(url);
  parsed.searchParams.set("token", token);
  return parsed.toString();
}

/** How long to ask a playback token to live: long enough for a viewing session. */
export const PLAYBACK_TOKEN_TTL_SECONDS = 4 * 60 * 60;

const MAX_NETWORK_RETRIES = 3;

export type FatalErrorAction = "retry-load" | "recover-media" | "fail";

/**
 * What to do when hls.js reports a fatal error: network blips are retried a
 * few times, decoder hiccups are recovered once, everything else is final.
 */
export function fatalErrorAction(errorType: string, attempts: { network: number; media: number }): FatalErrorAction {
  if (errorType === "networkError" && attempts.network < MAX_NETWORK_RETRIES) return "retry-load";
  if (errorType === "mediaError" && attempts.media < 1) return "recover-media";
  return "fail";
}
