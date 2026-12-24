import { readdir, readFile, unlink } from "node:fs/promises";
import path from "node:path";

import { DELETE_THRESHOLD_SEGMENTS } from "./ffmpeg/live-args";

/**
 * Segments a rendition keeps on disk behind the oldest one its playlist
 * lists. FFmpeg deletes at `DELETE_THRESHOLD_SEGMENTS` behind; the pruner
 * stays two further back, so it only removes what FFmpeg left behind (a
 * crash between writing a playlist and deleting, or segments a restarted
 * FFmpeg no longer tracks) and never a segment a viewer may still fetch.
 */
export const PRUNE_MARGIN_SEGMENTS = DELETE_THRESHOLD_SEGMENTS + 2;

function escapeRegExp(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

/** `<session id>_<rendition>_<n>.ts`, capturing `n`. Exact, so `720p` never matches `720p60`'s files. */
function segmentPattern(sessionId: string, rendition: string): RegExp {
  return new RegExp(`^${escapeRegExp(sessionId)}_${escapeRegExp(rendition)}_(\\d+)\\.ts$`);
}

/** The number of the oldest segment of the rendition a playlist lists, or null when it lists none. */
export function oldestListedSegment(playlist: string, sessionId: string, rendition: string): number | null {
  const pattern = segmentPattern(sessionId, rendition);
  let oldest: number | null = null;
  for (const line of playlist.split("\n")) {
    const number = pattern.exec(line.trim())?.[1];
    if (number === undefined) continue;
    const value = Number(number);
    if (oldest === null || value < oldest) oldest = value;
  }
  return oldest;
}

/**
 * The segment files to delete: for each rendition whose playlist is known,
 * those more than `margin` segments older than the oldest one it lists.
 * Files of renditions without a playlist (yet) and anything that is not a
 * segment of this session are left alone.
 */
export function staleSegments(options: {
  files: readonly string[];
  playlists: ReadonlyMap<string, string>;
  sessionId: string;
  margin?: number;
}): string[] {
  const margin = options.margin ?? PRUNE_MARGIN_SEGMENTS;
  const stale: string[] = [];
  for (const [rendition, playlist] of options.playlists) {
    const oldest = oldestListedSegment(playlist, options.sessionId, rendition);
    if (oldest === null) continue;
    const pattern = segmentPattern(options.sessionId, rendition);
    for (const file of options.files) {
      const number = pattern.exec(file)?.[1];
      if (number !== undefined && Number(number) < oldest - margin) stale.push(file);
    }
  }
  return stale;
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readIfPresent(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/**
 * Delete the segments in a session folder that have left their playlist's
 * window (see `staleSegments`). Returns how many it deleted. A file FFmpeg
 * deleted meanwhile is not an error.
 */
export async function pruneSegments(
  directory: string,
  sessionId: string,
  renditions: readonly string[],
  margin = PRUNE_MARGIN_SEGMENTS,
): Promise<number> {
  const playlists = new Map<string, string>();
  for (const rendition of renditions) {
    const playlist = await readIfPresent(path.join(directory, `${rendition}.m3u8`));
    if (playlist !== null) playlists.set(rendition, playlist);
  }
  if (playlists.size === 0) return 0;

  const files = await readdir(directory);
  let deleted = 0;
  for (const file of staleSegments({ files, playlists, sessionId, margin })) {
    try {
      await unlink(path.join(directory, file));
      deleted++;
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }
  return deleted;
}
