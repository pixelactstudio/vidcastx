import os from "node:os";
import type { TranscodeJobData, VideoImageJobData } from "@vidcastx/queue/types";
import { Queue, Worker } from "bullmq";

import { registerWorkerShutdown } from "@vidcastx/queue/shutdown";
import { QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";
import { killActiveMediaTools } from "@vidcastx/worker-kit/ffmpeg/run";
import { startHealthServer } from "@vidcastx/worker-kit/health";

import { env } from "./env";
import { ffmpegRuns } from "./ffmpeg/capabilities";
import { processImageJob } from "./image-job";
import { logger } from "./log";
import { processTranscodeJob } from "./process-job";
import { readinessChecks } from "./readiness";
import { sweepScratch } from "./scratch";

const transcodeQueue = new Queue<TranscodeJobData>(QUEUES.VIDEO_TRANSCODE, { connection: redis });

/** A job another worker on the same scratch volume is running keeps its directory. */
async function isJobActive(jobId: string): Promise<boolean> {
  const job = await transcodeQueue.getJob(jobId);
  return job !== undefined && (await job.getState()) === "active";
}

async function sweepLeftoverWorkspaces(): Promise<void> {
  try {
    const removed = await sweepScratch(os.tmpdir(), isJobActive);
    if (removed.length > 0) logger.info("removed scratch directories of jobs no longer running", { removed });
  } catch (error) {
    // Leftovers only cost disk space; the worker can still take jobs.
    logger.error("could not sweep the scratch directory", { error });
  }
}

async function main(): Promise<void> {
  // Before the worker takes a job, so nothing it is about to start is swept.
  await sweepLeftoverWorkspaces();

  const ffmpegAvailable = await ffmpegRuns();
  if (!ffmpegAvailable) logger.error("ffmpeg does not run on this machine; the health endpoint reports unavailable");

  const transcoderWorker = new Worker<TranscodeJobData>(QUEUES.VIDEO_TRANSCODE, processTranscodeJob, {
    connection: redis,
    concurrency: env.CONCURRENT_JOBS,
  });

  // Images (API-24) are short runs a viewer waits on: their own queue, so they never wait behind a transcode.
  const imageWorker = new Worker<VideoImageJobData>(QUEUES.VIDEO_IMAGE, processImageJob, {
    connection: redis,
    concurrency: env.IMAGE_CONCURRENT_JOBS,
  });
  imageWorker.on("failed", (job, error) => {
    logger.warn("image job failed", { jobId: job?.id, error });
  });

  logger.info("transcoder worker started", {
    concurrency: env.CONCURRENT_JOBS,
    encoder: env.HW_ENCODER,
    maxHeight: env.TRANSCODE_MAX_HEIGHT,
  });

  transcoderWorker.on("failed", (job, error) => {
    logger.warn("job failed", { jobId: job?.id, videoId: job?.data.videoId, attemptsMade: job?.attemptsMade, error });
  });

  transcoderWorker.on("completed", (job) => {
    logger.info("job completed", { jobId: job.id, videoId: job.data.videoId });
  });

  startHealthServer(
    transcoderWorker,
    env.HEALTH_PORT,
    undefined,
    readinessChecks({ ffmpegAvailable, minFreeBytes: env.TRANSCODE_MIN_FREE_MB * 1_048_576 }),
  ).then(
    () => {
      logger.info("health endpoint listening", { port: env.HEALTH_PORT, path: "/health" });
    },
    (error: unknown) => {
      logger.error("could not start the health endpoint", { port: env.HEALTH_PORT, error });
      process.exit(1);
    },
  );

  // One shutdown for both workers: each drains, and the process exits once, after both.
  const workers = {
    name: transcoderWorker.name,
    close: async (force?: boolean) => {
      await Promise.all([transcoderWorker.close(force), imageWorker.close(force)]);
    },
  };
  registerWorkerShutdown(workers, {
    label: "transcoder",
    graceMs: env.SHUTDOWN_GRACE_SECONDS * 1000,
    onGraceElapsed: () => {
      const killed = killActiveMediaTools();
      if (killed > 0) logger.warn("stopped FFmpeg runs still going at shutdown", { killed });
    },
  });
}

main().catch((error: unknown) => {
  logger.error("the transcoder could not start", { error });
  process.exit(1);
});
