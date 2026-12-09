import { statfs } from "node:fs/promises";
import type { RecordingDiskReport } from "@vidcastx/queue/types";
import type { Redis } from "ioredis";

import { LIVE_RECORDING_DISK_KEY } from "@vidcastx/queue/types";
import { startHeartbeat } from "@vidcastx/worker-kit/heartbeat";

/** How often the recordings volume is checked and reported. */
export const DISK_REPORT_INTERVAL_MS = 10_000;
/** The report expires after this long, so a worker that went away stops blocking ingest. */
export const DISK_REPORT_TTL_SECONDS = 30;

/** Free and total bytes of the file system holding `directory`. */
export type ReadDisk = (directory: string) => Promise<{ freeBytes: number; totalBytes: number }>;

export const readDisk: ReadDisk = async (directory) => {
  const stats = await statfs(directory);
  // `bavail`: what an unprivileged writer (MediaMTX) may still use, without the root reserve.
  return { freeBytes: stats.bavail * stats.bsize, totalBytes: stats.blocks * stats.bsize };
};

/** Check the recordings volume: full when less than `minFreeBytes` are left. */
export async function checkRecordingDisk(
  directory: string,
  minFreeBytes: number,
  read: ReadDisk = readDisk,
  now: Date = new Date(),
): Promise<RecordingDiskReport> {
  const { freeBytes, totalBytes } = await read(directory);
  return { freeBytes, totalBytes, minFreeBytes, full: freeBytes < minFreeBytes, checkedAt: now.toISOString() };
}

/** Check the volume once and publish the report for ingest (`LIVE_RECORDING_DISK_KEY`). */
export async function reportRecordingDisk(
  redis: Pick<Redis, "set">,
  directory: string,
  minFreeBytes: number,
  read: ReadDisk = readDisk,
): Promise<RecordingDiskReport> {
  const report = await checkRecordingDisk(directory, minFreeBytes, read);
  await redis.set(LIVE_RECORDING_DISK_KEY, JSON.stringify(report), "EX", DISK_REPORT_TTL_SECONDS);
  return report;
}

/**
 * Report the recordings volume now and every `intervalMs`, logging when it
 * turns full or recovers. Ingest refuses new live sessions while it is full.
 * Returns the stop.
 */
export function startDiskReporter(options: {
  redis: Pick<Redis, "set">;
  directory: string;
  minFreeBytes: number;
  intervalMs?: number;
  read?: ReadDisk;
}): () => Promise<void> {
  let wasFull = false;
  const beat = async (): Promise<void> => {
    const report = await reportRecordingDisk(options.redis, options.directory, options.minFreeBytes, options.read);
    if (report.full && !wasFull) {
      console.error(
        `[live] Recordings volume nearly full (${String(report.freeBytes)} bytes free, under ${String(report.minFreeBytes)}): new live sessions are refused`,
      );
    } else if (!report.full && wasFull) {
      console.warn("[live] Recordings volume has room again: live sessions are accepted");
    }
    wasFull = report.full;
  };
  beat().catch((error: unknown) => {
    console.error("[live] Could not report the recordings volume", error);
  });
  return startHeartbeat(beat, options.intervalMs ?? DISK_REPORT_INTERVAL_MS);
}
