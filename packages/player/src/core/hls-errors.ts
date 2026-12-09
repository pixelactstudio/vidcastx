const MAX_NETWORK_RETRIES = 3;

/** What to do about a fatal playback error. */
export type FatalErrorAction = "retry-load" | "recover-media" | "fail";

/** How often each kind of recovery was tried for the current source. */
export interface RecoveryAttempts {
  network: number;
  media: number;
}

/**
 * What to do when hls.js reports a fatal error: network blips are retried a
 * few times, decoder hiccups are recovered once, everything else is final.
 */
export function fatalErrorAction(errorType: string | null, attempts: RecoveryAttempts): FatalErrorAction {
  if (errorType === "networkError" && attempts.network < MAX_NETWORK_RETRIES) return "retry-load";
  if (errorType === "mediaError" && attempts.media < 1) return "recover-media";
  return "fail";
}

/**
 * The hls.js error type (`networkError`, `mediaError`, …) behind a media
 * element's error, or null when the error did not come from hls.js (native
 * playback, a decode error of the browser itself).
 */
export function hlsErrorType(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("data" in error)) return null;
  const { data } = error;
  if (typeof data !== "object" || data === null || !("type" in data)) return null;
  return typeof data.type === "string" ? data.type : null;
}
