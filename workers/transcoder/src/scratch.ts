import fsp from "node:fs/promises";
import path from "node:path";

import { InsufficientStorageError } from "./failure";

/** Every job's scratch directory starts with this, followed by the job id (`workspace.ts`). */
export const WORKSPACE_PREFIX = "vidcastx-transcode-";

/** A source needs about this many times its size on disk: itself, the renditions and the derived outputs. */
export const SCRATCH_SPACE_FACTOR = 2.5;

/** Bytes free for an unprivileged process in the file system that holds `directory`. */
export async function freeBytes(directory: string): Promise<number> {
  const stats = await fsp.statfs(directory);
  return stats.bavail * stats.bsize;
}

/** Bytes a job over a source of `sourceBytes` needs free before it starts. */
export function requiredScratchBytes(sourceBytes: number, minFreeBytes: number): number {
  return Math.ceil(sourceBytes * SCRATCH_SPACE_FACTOR) + minFreeBytes;
}

/** Throws `InsufficientStorageError` when `directory` has less free space than a source of `sourceBytes` needs. */
export async function assertScratchSpace(directory: string, sourceBytes: number, minFreeBytes: number): Promise<void> {
  const free = await freeBytes(directory);
  const needed = requiredScratchBytes(sourceBytes, minFreeBytes);
  if (free < needed) {
    throw new InsufficientStorageError(
      `${String(Math.floor(free / 1_048_576))} MB free in the scratch directory, ${String(Math.ceil(needed / 1_048_576))} MB needed`,
    );
  }
}

/** The job id a scratch directory belongs to, or undefined for anything else in the directory. */
export function workspaceJobId(name: string): string | undefined {
  return name.startsWith(WORKSPACE_PREFIX) && name.length > WORKSPACE_PREFIX.length
    ? name.slice(WORKSPACE_PREFIX.length)
    : undefined;
}

/**
 * Delete the scratch directories left by jobs that are no longer running: a
 * crash, an OOM kill or a deploy past the grace period skips a job's own
 * cleanup, and on the persistent scratch volume the leftovers would fill the
 * disk. A directory whose job `isActive` (on another worker sharing the
 * volume) is kept. Returns the names removed.
 */
export async function sweepScratch(
  tmpRoot: string,
  isActive: (jobId: string) => Promise<boolean>,
): Promise<string[]> {
  const entries = await fsp.readdir(tmpRoot, { withFileTypes: true });
  const removed: string[] = [];
  for (const entry of entries) {
    const jobId = entry.isDirectory() ? workspaceJobId(entry.name) : undefined;
    if (jobId === undefined || (await isActive(jobId))) continue;
    await fsp.rm(path.join(tmpRoot, entry.name), { recursive: true, force: true });
    removed.push(entry.name);
  }
  return removed;
}
