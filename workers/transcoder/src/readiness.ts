import os from "node:os";
import type { ReadinessChecks } from "@vidcastx/worker-kit/health";

import { redis } from "@vidcastx/redis";

import { logger } from "./log";
import { freeBytes } from "./scratch";

interface ReadinessOptions {
  /** `ffmpeg -version` ran at start-up. */
  ffmpegAvailable: boolean;
  /** The scratch directory must keep at least this much free. */
  minFreeBytes: number;
  /** Defaults: the shared Redis client and the OS temp directory. */
  pingRedis?: () => Promise<unknown>;
  scratchDirectory?: string;
}

async function passes(name: string, check: () => Promise<boolean>): Promise<boolean> {
  try {
    return await check();
  } catch (error) {
    logger.warn("readiness check failed", { check: name, error });
    return false;
  }
}

/**
 * What `/health` checks besides the worker running: Redis answers, FFmpeg
 * runs, and the scratch directory has room for a job, so an orchestrator
 * restarts or drains a worker that cannot do any work.
 */
export function readinessChecks(options: ReadinessOptions): ReadinessChecks {
  const { ffmpegAvailable, minFreeBytes, pingRedis = () => redis.ping(), scratchDirectory = os.tmpdir() } = options;
  return async () => {
    const [redisOk, diskOk] = await Promise.all([
      passes("redis", async () => (await pingRedis()) === "PONG"),
      passes("scratch", async () => (await freeBytes(scratchDirectory)) >= minFreeBytes),
    ]);
    return { redis: redisOk, ffmpeg: ffmpegAvailable, scratch: diskOk };
  };
}
