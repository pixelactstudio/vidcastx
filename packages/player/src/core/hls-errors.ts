const MAX_NETWORK_RETRIES = 3;
const MAX_SOURCE_RELOADS = 2;
/**
 * Statuses storage answers for a presigned URL that expired (or whose token did): asking again for
 * the same URL cannot work, only a fresh playlist from the API can.
 */
const EXPIRED_STATUSES = new Set([401, 403, 410]);
/** Seconds of playback past the last recovery after which the recovery budget starts again. */
export const RECOVERY_RESET_SECONDS = 10;

/** What to do about a fatal playback error. */
export type FatalErrorAction = "retry-load" | "recover-media" | "reload-source" | "fail";

/** How often each kind of recovery was tried since playback last ran smoothly. */
export interface RecoveryAttempts {
  network: number;
  media: number;
  /** Fresh playback metadata and playlist, resuming where the viewer was. */
  reload: number;
}

/**
 * What to do when hls.js reports a fatal error: network blips are retried a
 * few times, decoder hiccups are recovered once, and a refused or expired URL
 * (or a network error that outlasted its retries) reloads the source from the
 * API, twice at most. Everything else is final. Without a `manifest` there is
 * nothing to retry or recover: hls.js only asks for it again with a new source.
 */
export function fatalErrorAction(
  errorType: string | null,
  attempts: RecoveryAttempts,
  { status = null, manifest = true }: { status?: number | null; manifest?: boolean } = {},
): FatalErrorAction {
  if (errorType === "networkError") {
    const expired = status !== null && EXPIRED_STATUSES.has(status);
    if (manifest && !expired && attempts.network < MAX_NETWORK_RETRIES) return "retry-load";
    return attempts.reload < MAX_SOURCE_RELOADS ? "reload-source" : "fail";
  }
  if (errorType === "mediaError" && manifest && attempts.media < 1) return "recover-media";
  return "fail";
}

/**
 * The recovery attempts of one source. They start again once the video has
 * played on for `RECOVERY_RESET_SECONDS` past the last recovery, so a long
 * video over a flaky network survives more than a few blips in total.
 */
export class RecoveryBudget {
  #attempts: RecoveryAttempts = { network: 0, media: 0, reload: 0 };
  /** The playhead when the last recovery happened; null when none is pending. */
  #recoveredAt: number | null = null;

  get attempts(): Readonly<RecoveryAttempts> {
    return this.#attempts;
  }

  /** Counts a recovery of `kind`, tried with the playhead at `time` (seconds). */
  recovered(kind: keyof RecoveryAttempts, time: number): void {
    this.#attempts[kind] += 1;
    this.#recoveredAt = time;
  }

  /** The playhead moved to `time`; returns whether that cleared the budget. */
  progressed(time: number): boolean {
    if (this.#recoveredAt === null || time - this.#recoveredAt < RECOVERY_RESET_SECONDS) return false;
    this.#attempts = { network: 0, media: 0, reload: 0 };
    this.#recoveredAt = null;
    return true;
  }
}

function errorData(error: unknown): object | null {
  if (typeof error !== "object" || error === null || !("data" in error)) return null;
  const { data } = error;
  return typeof data === "object" && data !== null ? data : null;
}

/**
 * The hls.js error type (`networkError`, `mediaError`, …) behind a media
 * element's error, or null when the error did not come from hls.js (native
 * playback, a decode error of the browser itself).
 */
export function hlsErrorType(error: unknown): string | null {
  const data = errorData(error);
  if (!data || !("type" in data)) return null;
  return typeof data.type === "string" ? data.type : null;
}

/** The HTTP status of the request behind an hls.js load error, or null when there is none. */
export function hlsErrorStatus(error: unknown): number | null {
  const data = errorData(error);
  if (!data || !("response" in data)) return null;
  const { response } = data;
  if (typeof response !== "object" || response === null || !("code" in response)) return null;
  return typeof response.code === "number" ? response.code : null;
}

/** Whether the error is about the master playlist itself: it did not load, or nothing in it can play. */
export function hlsManifestFailed(error: unknown): boolean {
  const data = errorData(error);
  // `manifestLoadError`, `manifestLoadTimeOut`, `manifestParsingError`, `manifestIncompatibleCodecsError`.
  return data !== null && "details" in data && typeof data.details === "string" && data.details.startsWith("manifest");
}
