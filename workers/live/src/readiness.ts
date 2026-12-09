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
