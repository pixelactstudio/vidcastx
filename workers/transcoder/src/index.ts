import type { TranscodeJobData } from "@vidcastx/queue/types";
import { Worker } from "bullmq";

import { registerWorkerShutdown } from "@vidcastx/queue/shutdown";
import { QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { env } from "./env";
import { startHealthServer } from "@vidcastx/worker-kit/health";
import { processTranscodeJob } from "./process-job";

console.log("Native HLS Transcoder Worker Started. Listening for jobs...");

const transcoderWorker = new Worker<TranscodeJobData>(QUEUES.VIDEO_TRANSCODE, processTranscodeJob, {
  connection: redis,
  concurrency: env.CONCURRENT_JOBS,
});

transcoderWorker.on("failed", (job, err) => {
  console.log(`Job ${job?.id} completely failed after retries. Error: ${err.message}`);
});

transcoderWorker.on("completed", (job) => {
  console.log(`Job ${job.id} has completed successfully!`);
});

startHealthServer(transcoderWorker, env.HEALTH_PORT).then(
  () => {
    console.log(`Health endpoint listening on :${String(env.HEALTH_PORT)}/health`);
  },
  (error: unknown) => {
    console.error(`Could not start the health endpoint on :${String(env.HEALTH_PORT)}`, error);
    process.exit(1);
  },
);

registerWorkerShutdown(transcoderWorker, { label: "transcoder", graceMs: env.SHUTDOWN_GRACE_SECONDS * 1000 });
