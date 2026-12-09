import { createReadStream, mkdirSync } from "node:fs";
import type { LiveJobData } from "@vidcastx/queue/types";

import { MachineClient } from "@vidcastx/m2m";
import { Worker } from "@vidcastx/queue";
import { registerWorkerShutdown } from "@vidcastx/queue/shutdown";
import { QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";
import { deleteFile, uploadFile } from "@vidcastx/storage";
import { startHealthServer } from "@vidcastx/worker-kit/health";

import { createLiveApi } from "./api";
import { env, internalBaseUrl } from "./env";
import { liveInputUrl, liveRenditionUrl, redactSecret } from "./ffmpeg/live-args";
import { killAllFfmpeg } from "./ffmpeg/process";
import { LiveFiles } from "./live-files";
import { createLiveProcessor } from "./live-session";
import { startDiskReporter } from "./recording/disk";
import { startRecordingWorker } from "./recording/recording-worker";
import { EndAnnouncements } from "./session-end";
import { StreamHealthMonitor } from "./stream-health";

const files = new LiveFiles();
const announcements = new EndAnnouncements(redis.duplicate());
const api = createLiveApi(
  new MachineClient({ apiUrl: env.API_URL, clientId: env.LIVE_WORKER_ID, clientSecret: env.LIVE_WORKER_SECRET }),
);

function inputUrl(streamId: string): string {
  return liveInputUrl({
    host: env.MEDIAMTX_HOST,
    port: env.MEDIAMTX_RTSP_PORT,
    readSecret: env.LIVE_READ_SECRET,
    streamId,
  });
}

// The dashboard's input health (bitrate, frame rate, resolution, keyframes), sampled while someone looks.
const health = new StreamHealthMonitor({
  files,
  inputUrl,
  redact: (text) => redactSecret(redactSecret(text, env.LIVE_READ_SECRET), encodeURIComponent(env.LIVE_READ_SECRET)),
});

const liveWorker = new Worker<LiveJobData>(
  QUEUES.LIVE,
  createLiveProcessor({
    api,
    redis,
    announcements,
    files,
    outputRoot: env.LIVE_OUTPUT_DIR,
    baseUrl: internalBaseUrl(),
    inputUrl,
    readSecret: env.LIVE_READ_SECRET,
    encoder: env.HW_ENCODER,
    lowLatency: {
      publishUrl: (streamId, rendition) =>
        liveRenditionUrl({
          host: env.MEDIAMTX_HOST,
          port: env.MEDIAMTX_RTSP_PORT,
          readSecret: env.LIVE_READ_SECRET,
          streamId,
          rendition,
        }),
      hls: { url: `http://${env.MEDIAMTX_HOST}:${String(env.MEDIAMTX_HLS_PORT)}`, secret: env.LIVE_READ_SECRET },
    },
  }),
  // A session runs for hours: concurrency is the number of streams, not throughput.
  { connection: redis, concurrency: env.LIVE_MAX_STREAMS_PER_WORKER },
);

liveWorker.on("failed", (job, error) => {
  console.error("[live] Session job %s failed", String(job?.id), error);
});

// Ended sessions' recordings: MediaMTX's segments on the shared volume, joined and uploaded to `raw/`.
const recordingWorker = startRecordingWorker(
  {
    api,
    recordingsDir: env.LIVE_RECORDINGS_DIR,
    upload: async (key, file) => {
      await uploadFile(key, createReadStream(file), "video/mp4");
    },
    remove: async (key) => {
      await deleteFile(key);
    },
  },
  { connection: redis, concurrency: env.LIVE_RECORDING_CONCURRENCY },
);

// Ingest refuses new sessions while the recordings volume is nearly full.
mkdirSync(env.LIVE_RECORDINGS_DIR, { recursive: true });
const stopDiskReporter = startDiskReporter({
  redis,
  directory: env.LIVE_RECORDINGS_DIR,
  minFreeBytes: env.LIVE_RECORDING_MIN_FREE_MB * 1024 * 1024,
});

// A worker that exits leaves its FFmpeg processes behind otherwise; the sessions' jobs stall and move on.
process.once("exit", killAllFfmpeg);

announcements.start().then(
  () => {
    console.log("[live] Listening for live sessions (up to %s at once)", String(env.LIVE_MAX_STREAMS_PER_WORKER));
  },
  (error: unknown) => {
    console.error("[live] Could not subscribe to session ends", error);
    process.exit(1);
  },
);

startHealthServer(
  liveWorker,
  env.LIVE_HTTP_PORT,
  async (req, res) => (await health.serve(req, res)) || files.serve(req, res),
).then(
  () => {
    console.log("[live] Health and live files on :%s (%s)", String(env.LIVE_HTTP_PORT), internalBaseUrl());
  },
  (error: unknown) => {
    console.error("[live] Could not listen on :%s", String(env.LIVE_HTTP_PORT), error);
    process.exit(1);
  },
);

// One shutdown for both queues: sessions and recordings drain together within the grace period.
registerWorkerShutdown(
  {
    name: "live",
    close: async (force?: boolean) => {
      await Promise.all([liveWorker.close(force), recordingWorker.close(force), stopDiskReporter()]);
    },
  },
  { label: "live", graceMs: env.SHUTDOWN_GRACE_SECONDS * 1000 },
);
