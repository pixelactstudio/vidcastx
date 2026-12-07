import type { QueueOptions } from "bullmq";
import { Queue } from "bullmq";

import { redis } from "@vidcastx/redis";

import type { TranscodeJobData, VideoAiJobData, WebhookDeliveryJobData } from "./types";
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

// Consumers build workers through this package, so BullMQ stays a dependency of one workspace.
export { Queue, QueueEvents, UnrecoverableError, Worker } from "bullmq";
export type { Job } from "bullmq";
