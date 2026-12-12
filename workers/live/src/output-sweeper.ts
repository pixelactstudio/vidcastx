import { readdir, rm, rmdir, stat } from "node:fs/promises";
import path from "node:path";

/**
 * A session folder nothing has written to for this long belongs to no running session: FFmpeg adds
 * and prunes segments every few seconds, which touches the folder. Well past the 30 s linger.
 */
export const STALE_OUTPUT_MS = 10 * 60_000;

const SWEEP_INTERVAL_MS = 10 * 60_000;

function hasCode(error: unknown, ...codes: string[]): boolean {
  return error instanceof Error && "code" in error && typeof error.code === "string" && codes.includes(error.code);
}

function isMissing(error: unknown): boolean {
  return hasCode(error, "ENOENT");
}

/** Remove a stream folder if it is empty; a connection starting meanwhile keeps it (ENOTEMPTY). */
async function removeIfEmpty(folder: string): Promise<void> {
  try {
    await rmdir(folder);
  } catch (error) {
    if (!hasCode(error, "ENOENT", "ENOTEMPTY", "EEXIST")) throw error;
  }
}

async function listFolder(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch (error) {
    if (hasCode(error, "ENOENT", "ENOTDIR")) return [];
    throw error;
  }
}

/** Delete `folder` when nothing wrote to it for `staleMs` (and it is a folder); true when deleted. */
async function removeIfStale(folder: string, staleMs: number, now: number): Promise<boolean> {
  try {
    const info = await stat(folder);
    if (!info.isDirectory() || now - info.mtimeMs < staleMs) return false;
    await rm(folder, { recursive: true, force: true });
    return true;
  } catch (error) {
    // Deleted meanwhile by its own session's cleanup.
    if (isMissing(error)) return false;
    throw error;
  }
}

/**
 * Delete the connection folders (`<root>/<stream>/<connection>`) nothing has written to for `staleMs`
 * (LIVE-11): those of a worker that restarted, crashed or was killed before its 30 s cleanup ran,
 * then the stream folders this left empty. Workers sharing the volume are safe: their running sessions
 * write every few seconds. Returns the connection folders deleted, as `<stream>/<connection>`.
 */
export async function sweepStaleOutput(root: string, staleMs = STALE_OUTPUT_MS, now = Date.now()): Promise<string[]> {
  const removed: string[] = [];
  for (const stream of await listFolder(root)) {
    const streamFolder = path.join(root, stream);
    const connections = await listFolder(streamFolder);
    let left = connections.length;
    for (const connection of connections) {
      if (await removeIfStale(path.join(streamFolder, connection), staleMs, now)) {
        removed.push(`${stream}/${connection}`);
        left--;
      }
    }
    if (connections.length > 0 && left === 0) await removeIfEmpty(streamFolder);
  }
  return removed;
}

/** Sweep `root` now and every 10 minutes; returns the stop function. */
export function startOutputSweeper(root: string): () => void {
  const sweep = () => {
    sweepStaleOutput(root).then(
      (removed) => {
        if (removed.length > 0) console.log("[live] Deleted %s left-over session folders", String(removed.length));
      },
      (error: unknown) => {
        console.error("[live] Could not sweep the live output folder", error);
      },
    );
  };
  sweep();
  const timer = setInterval(sweep, SWEEP_INTERVAL_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}
