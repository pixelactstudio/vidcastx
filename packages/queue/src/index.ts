import type { QueueOptions } from "bullmq";
import { Queue } from "bullmq";

import { redis } from "@vidcastx/redis";

import type {
  EmailJobData,
  LiveJobData,
  LiveRecordingJobData,
  TranscodeJobData,
  VideoAiJobData,
  VideoImageJobData,
  VideoIngestJobData,
  WebhookDeliveryJobData,
} from "./types";
import { EMAIL_JOB_OPTIONS } from "./email";
import { DEFAULT_INGEST_SERVER_ID, liveRecordingQueueName, QUEUES, transcodeJobId } from "./types";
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

/** How a running transcode stands. */
export interface TranscodeState {
  /** 0 to 100. */
  progress: number;
  /** Each H.264 rendition with its own percentage; empty until they are planned. */
  renditions: { name: string; progress: number }[];
  /** Seconds left at the pace so far; null while it is too early to say. */
  etaSeconds: number | null;
}

/** Below this the pace is the download's, not the encoder's. */
const ETA_MIN_PERCENT = 12;

function percentOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(Math.round(value), 0), 100) : null;
}

/** The parts of a job's progress: a plain percentage, or `{ percent, renditions }`. */
function readProgress(progress: unknown): Pick<TranscodeState, "progress" | "renditions"> | null {
  const plain = percentOf(progress);
  if (plain !== null) return { progress: plain, renditions: [] };
  if (typeof progress !== "object" || progress === null || !("percent" in progress)) return null;
  const percent = percentOf(progress.percent);
  if (percent === null) return null;
  const renditions = "renditions" in progress ? progress.renditions : undefined;
  return {
    progress: percent,
    renditions:
      typeof renditions === "object" && renditions !== null
        ? Object.entries(renditions).map(([name, value]) => ({ name, progress: percentOf(value) ?? 0 }))
        : [],
  };
}

/**
 * How the running transcode of dispatch round `round` stands, as its worker
 * reports it on the job, or null when no job reports any.
 */
export async function transcodeState(videoId: string, round: number): Promise<TranscodeState | null> {
  const job = await transcodeQueue.getJob(transcodeJobId(videoId, round));
  const state = readProgress(job?.progress);
  if (!job || !state) return null;
  const { progress } = state;
  const elapsed = job.processedOn === undefined ? 0 : (Date.now() - job.processedOn) / 1000;
  const etaSeconds =
    elapsed > 0 && progress >= ETA_MIN_PERCENT && progress < 100
      ? Math.round((elapsed * (100 - progress)) / progress)
      : null;
  return { ...state, etaSeconds };
}

/** Lines of a transcode's log the studio shows at most. */
const MAX_LOG_LINES = 500;

/**
 * The log lines a video's transcode jobs wrote, oldest first, over every
 * dispatch round. A finished job's log goes with the job; a failed one's is
 * kept as long as the job (a week).
 */
export async function transcodeLog(videoId: string, lastRound: number): Promise<string[]> {
  const lines: string[] = [];
  for (let round = 0; round <= lastRound; round += 1) {
    const { logs } = await transcodeQueue.getJobLogs(transcodeJobId(videoId, round), 0, MAX_LOG_LINES - 1);
    lines.push(...logs);
  }
  return lines.slice(-MAX_LOG_LINES);
}

/** States in which BullMQ still holds a transcode job that no worker has taken. */
const UNSTARTED_JOB_STATES = new Set(["waiting", "delayed", "prioritized", "waiting-children"]);

/**
 * Remove the transcode job of dispatch round `round` if no worker has taken
 * it yet. Returns whether one was removed; a running job cannot be removed
 * (its worker holds the lock) and stops at its next report instead.
 */
export async function cancelPendingTranscodeJob(videoId: string, round: number): Promise<boolean> {
  const job = await transcodeQueue.getJob(transcodeJobId(videoId, round));
  if (!job || !UNSTARTED_JOB_STATES.has(await job.getState())) return false;
  await job.remove();
  return true;
}

/**
 * Remove a video's finished (failed or completed) transcode jobs of rounds
 * 0 to `lastRound` (`transcodeJobId`), so the video can be dispatched again
 * from round 0. BullMQ keeps failed jobs, and a new job with the id of a kept
 * one would never be added. Pending jobs are left alone.
 */
export async function removeFinishedTranscodeJobs(videoId: string, lastRound: number): Promise<void> {
  for (let round = 0; round <= lastRound; round += 1) {
    const job = await transcodeQueue.getJob(transcodeJobId(videoId, round));
    if (!job) continue;
    const state = await job.getState();
    if (state === "failed" || state === "completed") await job.remove();
  }
}

/**
 * Images rendered on request (API-24): short jobs, one try (the next request
 * asks again), gone from Redis once done.
 */
export const videoImageQueue = new Queue<VideoImageJobData>(QUEUES.VIDEO_IMAGE, {
  connection: redis,
  defaultJobOptions: { attempts: 1, removeOnComplete: true, removeOnFail: { age: 60 * 60 } },
});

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
