import type { QueueOptions } from "bullmq";
import { Queue } from "bullmq";

import { redis } from "@vidcastx/redis";

import type {
  LiveJobData,
  LiveRecordingJobData,
  TranscodeJobData,
  VideoAiJobData,
  VideoIngestJobData,
  WebhookDeliveryJobData,
} from "./types";
import { QUEUES } from "./types";
import { WEBHOOK_JOB_OPTIONS } from "./webhooks";

const defaultOptions: QueueOptions = {
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 1000,
    },
    removeOnComplete: true,
    removeOnFail: false,
  },
};

export const transcodeQueue = new Queue<TranscodeJobData>(QUEUES.VIDEO_TRANSCODE, defaultOptions);

export const webhookDeliveryQueue = new Queue<WebhookDeliveryJobData>(QUEUES.WEBHOOK_DELIVERY, {
  connection: redis,
  defaultJobOptions: WEBHOOK_JOB_OPTIONS,
});

/**
 * AI runs call paid APIs, so retries are few and spaced out. A retry only
 * repeats the stages that have not completed yet.
 */
export const videoAiQueue = new Queue<VideoAiJobData>(QUEUES.VIDEO_AI, {
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 30_000 },
    removeOnComplete: true,
    removeOnFail: { age: 7 * 24 * 60 * 60 },
  },
});

/**
 * Fetching a source URL is not retried: a failure marks the video failed and
 * the caller can create it again. Failed jobs (and the URL they carry) are
 * kept only a day.
 */
export const videoIngestQueue = new Queue<VideoIngestJobData>(QUEUES.VIDEO_INGEST, {
  connection: redis,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: true,
    removeOnFail: { age: 24 * 60 * 60 },
  },
});

/**
 * One job per live session (job id = session id), running as long as the
 * stream does. Not retried: the worker restarts FFmpeg itself and reports a
 * session it cannot keep up as errored, the API queues a session again when
 * its encoder reconnects (replacing the finished job), and the reconciliation
 * cron re-adds a job that went missing. A worker that dies mid-session leaves
 * the job stalled, and BullMQ hands it to another worker.
 */
export const liveQueue = new Queue<LiveJobData>(QUEUES.LIVE, {
  connection: redis,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: true,
    removeOnFail: { age: 24 * 60 * 60 },
  },
});

/**
 * One job per ended live session (job id = session id). Retried with backoff
 * (joining and uploading a long recording can fail on a busy disk or
 * network); the segments stay on disk until the upload succeeds. The live
 * worker reports a job that ran out of attempts, which fails the video.
 */
export const liveRecordingQueue = new Queue<LiveRecordingJobData>(QUEUES.LIVE_RECORDING, {
  connection: redis,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: "exponential", delay: 30_000 },
    removeOnComplete: true,
    removeOnFail: { age: 7 * 24 * 60 * 60 },
  },
});

// Consumers build workers through this package, so BullMQ stays a dependency of one workspace.
export { Queue, QueueEvents, UnrecoverableError, Worker } from "bullmq";
export type { Job } from "bullmq";
