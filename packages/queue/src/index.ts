import type { QueueOptions } from "bullmq";
import { Queue } from "bullmq";

import { redis } from "@vidcastx/redis";

import type { TranscodeJobData, WebhookDeliveryJobData } from "./types";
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

// Consumers build workers through this package, so BullMQ stays a dependency of one workspace.
export { Queue, QueueEvents, UnrecoverableError, Worker } from "bullmq";
export type { Job } from "bullmq";
