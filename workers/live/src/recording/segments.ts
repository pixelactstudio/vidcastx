import { readdir, stat } from "node:fs/promises";
import path from "node:path";

/**
 * MediaMTX's recordings (`mediamtx.yml`): a live stream whose session records is recorded to
 * fMP4 segment files at `<recordings>/live/<stream id>/<start>.mp4`, where
 * `<start>` is when MediaMTX began the file, in UTC, as
 * `%Y-%m-%d_%H-%M-%S-%f` (microseconds). A new file starts when the encoder
 * (re)connects and every `recordSegmentDuration` after that.
 *
 * A session's segments are the files its stream started while the session
 * was open. MediaMTX starts recording a moment before it reports the stream
 * online (when the session opens), so the start is given some slack.
 */

/** How long before the session's start its first segment may have begun. */
export const SEGMENT_START_SLACK_MS = 10_000;

const SEGMENT_NAME = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})-(\d{6})\.mp4$/;

export interface Segment {
  file: string;
  startedAt: Date;
}

/** The start of a segment from its file name, or null when the file is not a segment. */
export function segmentStart(fileName: string): Date | null {
  const match = SEGMENT_NAME.exec(fileName);
  if (!match) return null;
  const part = (index: number): number => Number(match[index]);
  const ms = Date.UTC(part(1), part(2) - 1, part(3), part(4), part(5), part(6), Math.floor(part(7) / 1000));
  return Number.isNaN(ms) ? null : new Date(ms);
}

/** The folder MediaMTX records a live stream into. */
export function streamRecordingDir(recordingsDir: string, streamId: string): string {
  return path.join(recordingsDir, "live", streamId);
}

/** Every segment of a stream, oldest first. A stream that never recorded has none. */
export async function listSegments(recordingsDir: string, streamId: string): Promise<Segment[]> {
  const directory = streamRecordingDir(recordingsDir, streamId);
  let names: string[];
  try {
    names = await readdir(directory);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
  const segments: Segment[] = [];
  for (const name of names) {
    const startedAt = segmentStart(name);
    if (startedAt) segments.push({ file: path.join(directory, name), startedAt });
  }
  return segments.toSorted((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
}

/** The segments a session recorded: begun from (just before) its start until its end. */
export function sessionSegments(segments: readonly Segment[], startedAt: Date, endedAt: Date): Segment[] {
  const from = startedAt.getTime() - SEGMENT_START_SLACK_MS;
  const until = endedAt.getTime();
  return segments.filter((segment) => {
    const start = segment.startedAt.getTime();
    return start >= from && start < until;
  });
}

/** The newest modification time among `files`, in ms. */
async function lastWrite(files: readonly string[]): Promise<number> {
  const times = await Promise.all(files.map(async (file) => (await stat(file)).mtimeMs));
  return Math.max(0, ...times);
}

/**
 * Wait until MediaMTX has stopped writing to `files`: none modified for
 * `quietMs`. An encoder ended through the API (`complete`) keeps sending
 * until ingest disconnects it, and its last segment grows until then. Gives
 * up waiting after `maxWaitMs` and returns false.
 */
export async function waitUntilWritten(
  files: readonly string[],
  options: { quietMs: number; maxWaitMs: number; pollMs?: number; now?: () => number },
): Promise<boolean> {
  const now = options.now ?? Date.now;
  const deadline = now() + options.maxWaitMs;
  for (;;) {
    if (now() - (await lastWrite(files)) >= options.quietMs) return true;
    if (now() >= deadline) return false;
    await new Promise((resolve) => {
      setTimeout(resolve, options.pollMs ?? 1000);
    });
  }
}
