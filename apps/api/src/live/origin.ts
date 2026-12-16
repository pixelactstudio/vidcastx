import { liveOwnerKey } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

/**
 * Reading a live stream's HLS output from the live worker that runs it (L3).
 *
 * The worker registers its internal base URL as `live:owner:<stream id>` in
 * Redis while it runs the stream, and serves `GET <base>/live/<stream id>/<file>`
 * (the master `index.m3u8`, rendition playlists and segments) on the internal
 * network only. Playback proxies those files: viewers never reach a worker.
 */

/** The worker's master playlist of every live output, standard or passthrough. */
export const LIVE_MASTER_PLAYLIST = "index.m3u8";

/** The live captions' subtitles media playlist a captioned session's worker writes (L12). */
export const LIVE_CAPTIONS_PLAYLIST = "captions.m3u8";

/** How long the API waits for a worker. A live player retries a playlist within seconds anyway. */
export const LIVE_ORIGIN_TIMEOUT_MS = 5000;

/**
 * Live playlists change with every segment (2 s): the API keeps each one for
 * 1 s, so any number of viewers cost the worker one request per playlist per second.
 */
export const LIVE_PLAYLIST_TTL_MS = 1000;

function playlistCacheKey(streamId: string, file: string): string {
  return `playback:live-playlist:${streamId}:${file}`;
}

/**
 * - `ok`: the worker answered with the file.
 * - `missing`: the worker runs the stream but has no such file (404).
 * - `unavailable`: no worker owns the stream right now, or it could not be reached.
 */
export type OriginResult<T> = { kind: "ok"; value: T } | { kind: "missing" } | { kind: "unavailable" };

function isNetworkFailure(error: unknown): boolean {
  // fetch rejects with a TypeError when the connection fails, and a DOMException when the timeout aborts it.
  if (error instanceof TypeError) return true;
  return error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
}

/** The worker's answer for `file` of `streamId` (body unread), or why there is none. */
async function fetchFromOwner(streamId: string, file: string, method: "GET" | "HEAD"): Promise<OriginResult<Response>> {
  const owner = await redis.get(liveOwnerKey(streamId));
  if (!owner) return { kind: "unavailable" };

  const url = `${owner}/live/${encodeURIComponent(streamId)}/${encodeURIComponent(file)}`;
  let response: Response;
  try {
    response = await fetch(url, { method, signal: AbortSignal.timeout(LIVE_ORIGIN_TIMEOUT_MS) });
  } catch (error) {
    if (!isNetworkFailure(error)) throw error;
    console.error(`[live] Could not reach the live worker of ${streamId} at ${owner}`, error);
    return { kind: "unavailable" };
  }

  if (response.ok) return { kind: "ok", value: response };
  await response.body?.cancel();
  if (response.status === 404) return { kind: "missing" };
  console.error(`[live] The live worker of ${streamId} answered ${String(response.status)} for ${file}`);
  return { kind: "unavailable" };
}

/**
 * How long a session's last playlists are kept after they were last read from its worker: the
 * window in which viewers of a session that just ended get its final playlist (LIVE-14).
 */
export const FINAL_PLAYLIST_TTL_SECONDS = 120;

function finalPlaylistKey(sessionId: string, file: string): string {
  return `playback:live-final:${sessionId}:${file}`;
}

/**
 * A playlist of `streamId` from its worker, cached for `LIVE_PLAYLIST_TTL_MS`. With `sessionId`, each
 * fresh copy is also kept as that session's latest for `FINAL_PLAYLIST_TTL_SECONDS`, so it can still
 * be served, as a finished playlist, once the session has ended (`readFinalPlaylist`).
 */
export async function readLivePlaylist(
  streamId: string,
  file: string,
  sessionId?: string,
): Promise<OriginResult<string>> {
  const key = playlistCacheKey(streamId, file);
  const cached = await redis.get(key);
  if (cached !== null) return { kind: "ok", value: cached };

  const result = await fetchFromOwner(streamId, file, "GET");
  if (result.kind !== "ok") return result;
  const text = await result.value.text();
  await redis.set(key, text, "PX", LIVE_PLAYLIST_TTL_MS);
  if (sessionId !== undefined)
    await redis.set(finalPlaylistKey(sessionId, file), text, "EX", FINAL_PLAYLIST_TTL_SECONDS);
  return { kind: "ok", value: text };
}

/** The last copy of a playlist of an ended session, when it was read in its last two minutes; null otherwise. */
export async function readFinalPlaylist(sessionId: string, file: string): Promise<string | null> {
  return redis.get(finalPlaylistKey(sessionId, file));
}

/** A segment of `streamId` from its worker, to be streamed to the viewer (never buffered or cached here). */
export function openLiveSegment(
  streamId: string,
  file: string,
  method: "GET" | "HEAD",
): Promise<OriginResult<Response>> {
  return fetchFromOwner(streamId, file, method);
}
