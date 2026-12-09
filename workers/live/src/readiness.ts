import { readFile } from "node:fs/promises";
import path from "node:path";

import { MASTER_PLAYLIST } from "./ffmpeg/live-args";

/** True when a media playlist lists at least one segment. */
export function playlistHasSegments(playlist: string): boolean {
  return playlist.includes("#EXTINF:");
}

async function readIfPresent(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Whether viewers can start watching: the master playlist exists and every
 * rendition's playlist lists a segment.
 */
export async function outputIsPlayable(outputDir: string, renditions: readonly string[]): Promise<boolean> {
  if ((await readIfPresent(path.join(outputDir, MASTER_PLAYLIST))) === null) return false;
  const playlists = await Promise.all(renditions.map((name) => readIfPresent(path.join(outputDir, `${name}.m3u8`))));
  return playlists.every((playlist) => playlist !== null && playlistHasSegments(playlist));
}

/** How long one readiness check waits for MediaMTX (its playlist answers once the first segment exists). */
const MEDIAMTX_CHECK_TIMEOUT_MS = 5000;

/** Reads MediaMTX's Low-Latency HLS as its "CDN" (`hlsCDNSecret`): no per-viewer session, no auth hook. */
export interface MediaMtxHls {
  /** `http://mediamtx:8888`, no trailing slash. */
  url: string;
  /** MediaMTX's `hlsCDNSecret` (the live read secret). */
  secret: string;
}

/**
 * Whether MediaMTX has Low-Latency HLS for every path (`live/<id>` or `live/<id>/<rendition>`):
 * its multivariant playlist answers once a path has its first segment, and 404s while the path
 * has no publisher yet. Asking also starts MediaMTX's packager for the path, so the first viewer
 * does not wait for it.
 */
export async function mediaMtxIsPlayable(
  hls: MediaMtxHls,
  paths: readonly string[],
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const answers = await Promise.all(
    paths.map(async (mtxPath) => {
      const encoded = mtxPath
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/");
      const response = await fetchImpl(`${hls.url}/${encoded}/index.m3u8`, {
        headers: { authorization: `Bearer ${hls.secret}` },
        signal: AbortSignal.timeout(MEDIAMTX_CHECK_TIMEOUT_MS),
      });
      await response.body?.cancel();
      if (response.ok) return true;
      if (response.status === 404) return false;
      throw new Error(`MediaMTX answered ${String(response.status)} for ${mtxPath}`);
    }),
  );
  return answers.every(Boolean);
}
