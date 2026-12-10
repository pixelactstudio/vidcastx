import type { QueueOptions } from "bullmq";
import { Queue } from "bullmq";

import { redis } from "@vidcastx/redis";

import type {
  EmailJobData,
  LiveJobData,
  LiveRecordingJobData,
  TranscodeJobData,
  VideoAiJobData,
  VideoIngestJobData,
  WebhookDeliveryJobData,
} from "./types";
import { EMAIL_JOB_OPTIONS } from "./email";
import { DEFAULT_INGEST_SERVER_ID, liveRecordingQueueName, QUEUES } from "./types";
import { WEBHOOK_JOB_OPTIONS } from "./webhooks";

/**
 * Failed transcode jobs are kept a week (at most 10,000), long enough to
 * inspect; the video row keeps its own failure reason after that.
 */
const TRANSCODE_JOB_OPTIONS = {
  attempts: 3,
  backoff: {
    type: "exponential",
    delay: 1000,
  },
  removeOnComplete: true,
  removeOnFail: { age: 7 * 24 * 60 * 60, count: 10_000 },
} as const;

const defaultOptions: QueueOptions = {
  connection: redis,
  defaultJobOptions: TRANSCODE_JOB_OPTIONS,
};

export const transcodeQueue = new Queue<TranscodeJobData>(QUEUES.VIDEO_TRANSCODE, defaultOptions);

export const webhookDeliveryQueue = new Queue<WebhookDeliveryJobData>(QUEUES.WEBHOOK_DELIVERY, {
  connection: redis,
  defaultJobOptions: WEBHOOK_JOB_OPTIONS,
});

/** Outgoing email (verification, password reset, invitations, notices), delivered by the API with retries. */
export const emailQueue = new Queue<EmailJobData>(QUEUES.EMAIL, {
  connection: redis,
  defaultJobOptions: EMAIL_JOB_OPTIONS,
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
 * One job per connection of a live session (`liveJobId`), running while the
 * encoder publishes. Not retried: the worker restarts FFmpeg itself and
 * reports a session it cannot keep up as errored, the API queues the
 * session's next connection when its encoder reconnects, and the
 * reconciliation cron re-adds a job that went missing. A worker that dies
 * mid-session leaves the job stalled, and BullMQ hands it to another worker.
 */
export const liveQueue = new Queue<LiveJobData>(QUEUES.LIVE, {
  connection: redis,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: true,
    removeOnFail: true,
  },
});

const liveRecordingQueues = new Map<string, Queue<LiveRecordingJobData>>();

/**
 * The `live-recording` queue of one ingest server (`liveRecordingQueueName`):
 * one job per ended live session (job id = session id). Retried with backoff
 * (joining and uploading a long recording can fail on a busy disk or
 * network); the segments stay on disk until the upload succeeds. The live
 * worker reports a job that ran out of attempts, which fails the video.
 */
export function liveRecordingQueueFor(serverId: string): Queue<LiveRecordingJobData> {
  const name = liveRecordingQueueName(serverId);
  let queue = liveRecordingQueues.get(name);
  if (!queue) {
    queue = new Queue<LiveRecordingJobData>(name, {
      connection: redis,
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: "exponential", delay: 30_000 },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 24 * 60 * 60 },
      },
    });
    liveRecordingQueues.set(name, queue);
  }
  return queue;
}

/** The default ingest server's `live-recording` queue (an install with one MediaMTX). */
export const liveRecordingQueue = liveRecordingQueueFor(DEFAULT_INGEST_SERVER_ID);

// Consumers build workers through this package, so BullMQ stays a dependency of one workspace.
export { DelayedError, Queue, QueueEvents, UnrecoverableError, Worker } from "bullmq";
export type { Job } from "bullmq";
