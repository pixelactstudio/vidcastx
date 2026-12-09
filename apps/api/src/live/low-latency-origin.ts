import { redis } from "@vidcastx/redis";

import type { IngestServer } from "./ingest-servers";
import type { OriginResult } from "./origin";
import { liveSettings } from "./settings";

/**
 * Reading Low-Latency HLS from MediaMTX's HLS server (decision Q6, batch L9).
 *
 * A `low` latency session plays from MediaMTX, which packages LL-HLS (fMP4 parts of ~200 ms,
 * blocking playlist reloads, preload hints):
 *
 * - standard mode (Q6 option A): the live worker encodes the ladder and publishes each rendition
 *   back into MediaMTX as `live/<stream id>/<rendition>`;
 * - passthrough mode (option B): MediaMTX packages the encoder's own stream, `live/<stream id>`.
 *
 * The API reads it as MediaMTX's "CDN" (`Authorization: Bearer <hlsCDNSecret>`, which is
 * `LIVE_READ_SECRET`): one stateless session per path, no cookies, no per-viewer redirects. The HLS
 * server listens on the internal network only, like the control API.
 */

/** The rendition name of a passthrough session: MediaMTX packages the ingest path itself. */
export const PASSTHROUGH_RENDITION = "source";

/** MediaMTX's multivariant playlist of a path. */
export const MEDIAMTX_MULTIVARIANT = "index.m3u8";

/**
 * A blocking playlist reload waits for the part it asks for: MediaMTX answers as soon as it
 * exists (≈ one part, at most a segment). The spec asks servers to hold up to three target
 * durations; the player gives up long before this.
 */
export const LOW_LATENCY_PLAYLIST_TIMEOUT_MS = 10_000;

/** A part named by a preload hint is held until it is complete (a part, ~200 ms). */
const LOW_LATENCY_FILE_TIMEOUT_MS = 5000;

/** The composed master playlist is cached like the worker's playlists: one build per second at most. */
const MASTER_TTL_MS = 1000;

/** The answer of MediaMTX, plus `bad-request`: a blocking reload too far ahead of the stream (400). */
export type LowLatencyResult<T> = OriginResult<T> | { kind: "bad-request" };

let override: string | null = null;

/** Point the API at another MediaMTX HLS server for every ingest server (tests use a fake one); null: each server's own. */
export function setLowLatencyOrigin(url: string | null): void {
  override = url === null ? null : url.replace(/\/+$/, "");
}

/** The HLS server of the MediaMTX a session's stream is on (its ingest server's, L14). */
export function lowLatencyOriginOf(server: IngestServer): string {
  return override ?? server.hls.url;
}

/** The MediaMTX path of a rendition of a low-latency session. */
export function mediaMtxRenditionPath(streamId: string, rendition: string): string {
  return rendition === PASSTHROUGH_RENDITION ? `live/${streamId}` : `live/${streamId}/${rendition}`;
}

function isNetworkFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  return error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
}

async function fetchFromMediaMtx(
  origin: string,
  path: string,
  file: string,
  options: { query?: URLSearchParams; method: "GET" | "HEAD"; timeoutMs: number },
): Promise<LowLatencyResult<Response>> {
  const secret = liveSettings.readSecret;
  if (secret === undefined) return { kind: "unavailable" };
  const query = options.query && options.query.size > 0 ? `?${options.query.toString()}` : "";
  const encodedPath = path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const url = `${origin}/${encodedPath}/${encodeURIComponent(file)}${query}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method,
      headers: { authorization: `Bearer ${secret}` },
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch (error) {
    if (!isNetworkFailure(error)) throw error;
    console.error(`[live] Could not read ${path}/${file} from MediaMTX`, error);
    return { kind: "unavailable" };
  }

  if (response.ok) return { kind: "ok", value: response };
  await response.body?.cancel();
  if (response.status === 404) return { kind: "missing" };
  if (response.status === 400) return { kind: "bad-request" };
  console.error(`[live] MediaMTX answered ${String(response.status)} for ${path}/${file}`);
  return { kind: "unavailable" };
}

/**
 * A playlist of `path` (the multivariant `index.m3u8`, or a media playlist such as
 * `video1_stream.m3u8`), with the blocking reload parameters passed through as they came.
 */
export async function readLowLatencyPlaylist(
  origin: string,
  path: string,
  file: string,
  query?: URLSearchParams,
): Promise<LowLatencyResult<string>> {
  const result = await fetchFromMediaMtx(origin, path, file, {
    query,
    method: "GET",
    timeoutMs: LOW_LATENCY_PLAYLIST_TIMEOUT_MS,
  });
  if (result.kind !== "ok") return result;
  return { kind: "ok", value: await result.value.text() };
}

/** An init section, segment or part of `path`, to stream to the viewer (never buffered here). */
export function openLowLatencyFile(
  origin: string,
  path: string,
  file: string,
  method: "GET" | "HEAD",
): Promise<LowLatencyResult<Response>> {
  return fetchFromMediaMtx(origin, path, file, { method, timeoutMs: LOW_LATENCY_FILE_TIMEOUT_MS });
}

/**
 * The master playlist of a low-latency session, built by `build` at most once per second. It must
 * not depend on the viewer (no token in it): the caller adds those when it answers.
 */
export async function cachedLowLatencyMaster(
  streamId: string,
  sessionId: string,
  build: () => Promise<LowLatencyResult<string>>,
): Promise<LowLatencyResult<string>> {
  const key = `playback:live-ll-master:${streamId}:${sessionId}`;
  const cached = await redis.get(key);
  if (cached !== null) return { kind: "ok", value: cached };
  const result = await build();
  if (result.kind === "ok") await redis.set(key, result.value, "PX", MASTER_TTL_MS);
  return result;
}
