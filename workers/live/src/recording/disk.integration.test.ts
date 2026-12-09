import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { LIVE_RECORDING_DISK_KEY, liveRecordingDiskKey } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { DISK_REPORT_TTL_SECONDS, readDisk, reportRecordingDisk, startDiskReporter } from "./disk";

const ReportSchema = z.object({
  freeBytes: z.number(),
  totalBytes: z.number(),
  minFreeBytes: z.number(),
  full: z.boolean(),
  checkedAt: z.string(),
});

let directory = "";

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "live-disk-"));
  await redis.del(LIVE_RECORDING_DISK_KEY, liveRecordingDiskKey("b"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

afterAll(() => {
  redis.disconnect();
});

async function storedReport() {
  const raw = await redis.get(LIVE_RECORDING_DISK_KEY);
  return raw === null ? null : ReportSchema.parse(JSON.parse(raw));
}

describe("the recordings volume check", () => {
  it("reads the real file system holding the recordings", async () => {
    const disk = await readDisk(directory);

    expect(disk.totalBytes).toBeGreaterThan(0);
    expect(disk.freeBytes).toBeGreaterThan(0);
    expect(disk.freeBytes).toBeLessThanOrEqual(disk.totalBytes);
  });

  it("publishes a report ingest reads, expiring on its own", async () => {
    const report = await reportRecordingDisk(redis, directory, 1);

    expect(report.full).toBe(false);
    expect(await storedReport()).toEqual(report);
    const ttl = await redis.ttl(LIVE_RECORDING_DISK_KEY);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(DISK_REPORT_TTL_SECONDS);
  });

  it("reports the volume full when less than the minimum is free", async () => {
    // More free space than any CI runner has.
    const report = await reportRecordingDisk(redis, directory, Number.MAX_SAFE_INTEGER);

    expect(report.full).toBe(true);
    expect((await storedReport())?.full).toBe(true);
  });

  it("reports a named ingest server's volume under that server's key only", async () => {
    const stop = startDiskReporter({
      redis,
      directory,
      minFreeBytes: Number.MAX_SAFE_INTEGER,
      intervalMs: 50,
      key: liveRecordingDiskKey("b"),
    });

    await expect.poll(() => redis.get(liveRecordingDiskKey("b")), { timeout: 5000 }).not.toBeNull();
    await stop();

    expect(liveRecordingDiskKey("b")).toBe("live:recordings:disk:b");
    expect(ReportSchema.parse(JSON.parse((await redis.get(liveRecordingDiskKey("b"))) ?? "null")).full).toBe(true);
    expect(await storedReport()).toBeNull();
  });

  it("reports at once and on every beat until stopped", async () => {
    let reads = 0;
    const stop = startDiskReporter({
      redis,
      directory,
      minFreeBytes: 1,
      intervalMs: 50,
      read: async (dir) => {
        reads += 1;
        return readDisk(dir);
      },
    });

    await expect.poll(() => reads, { timeout: 5000 }).toBeGreaterThanOrEqual(3);
    await stop();
    const settled = reads;
    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });

    expect(reads).toBe(settled);
    expect((await storedReport())?.full).toBe(false);
  });
});
