import { createReadStream, mkdirSync } from "node:fs";
import type { LiveJobData } from "@vidcastx/queue/types";

import { MachineClient } from "@vidcastx/m2m";
import { Worker } from "@vidcastx/queue";
import { registerWorkerShutdown } from "@vidcastx/queue/shutdown";
import { liveRecordingDiskKey, liveRecordingQueueName, QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";
import { deleteFile, uploadFile } from "@vidcastx/storage";
import { startHealthServer } from "@vidcastx/worker-kit/health";

import { createLiveApi } from "./api";
import { SessionSlots, startCapacityReporter } from "./capacity";
import { createTranscriber, resolveSttConfig } from "./captions/stt";
import { env, internalBaseUrl } from "./env";
import { ingestHlsUrlOf, ingestHostOf, liveInputUrl, liveRenditionUrl, redactSecret } from "./ffmpeg/live-args";
import { killAllFfmpeg } from "./ffmpeg/process";
import { LiveFiles } from "./live-files";
import { createLiveProcessor, runPendingCleanups } from "./live-session";
import { startOutputSweeper } from "./output-sweeper";
import { startDiskReporter } from "./recording/disk";
import { startRecordingWorker } from "./recording/recording-worker";
import { EndAnnouncements } from "./session-end";
import { StreamHealthMonitor } from "./stream-health";

const files = new LiveFiles();
const stt = resolveSttConfig(env);
const announcements = new EndAnnouncements(redis.duplicate());
const api = createLiveApi(
  new MachineClient({ apiUrl: env.API_URL, clientId: env.LIVE_WORKER_ID, clientSecret: env.LIVE_WORKER_SECRET }),
);

// The ingest server of each stream this worker has run, as its latest job named it.
const ingestOfStream = new Map<string, LiveJobData["ingest"]>();

// Each job names the ingest server its stream is on; MEDIAMTX_HOST serves jobs that name none.
function inputUrl(streamId: string): string {
  return liveInputUrl({
    ...ingestHostOf(ingestOfStream.get(streamId), { host: env.MEDIAMTX_HOST, port: env.MEDIAMTX_RTSP_PORT }),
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

// The session slots ingest checks before it lets a new encoder in (LIVE-02).
const slots = new SessionSlots(env.LIVE_MAX_STREAMS_PER_WORKER);

const processLive = createLiveProcessor({
    api,
    redis,
    announcements,
    files,
    outputRoot: env.LIVE_OUTPUT_DIR,
    baseUrl: internalBaseUrl(),
    inputUrl: ({ streamId, ingest }) => {
      ingestOfStream.set(streamId, ingest);
      return inputUrl(streamId);
    },
    readSecret: env.LIVE_READ_SECRET,
    encoder: env.HW_ENCODER,
    preset: env.LIVE_PRESET,
    maxHeight: env.LIVE_MAX_HEIGHT,
    // Low latency goes through the session's own ingest server too: its renditions are published
    // back there, and its LL-HLS is read there.
    lowLatency: {
      publishUrl: ({ streamId, ingest }, rendition) =>
        liveRenditionUrl({
          ...ingestHostOf(ingest, { host: env.MEDIAMTX_HOST, port: env.MEDIAMTX_RTSP_PORT }),
          readSecret: env.LIVE_READ_SECRET,
          streamId,
          rendition,
        }),
      hls: ({ ingest }) => ({
        url: ingestHlsUrlOf(ingest, { host: env.MEDIAMTX_HOST, port: env.MEDIAMTX_HLS_PORT }),
        secret: env.LIVE_READ_SECRET,
      }),
    },
    transcribe: stt ? createTranscriber(stt) : undefined,
});

const liveWorker = new Worker<LiveJobData>(
  QUEUES.LIVE,
  (job) => slots.hold(() => processLive(job)),
  // A session runs for hours: concurrency is the number of streams, not throughput.
  { connection: redis, concurrency: env.LIVE_MAX_STREAMS_PER_WORKER },
);

liveWorker.on("failed", (job, error) => {
  console.error("[live] Session job %s failed", String(job?.id), error);
});

// Ended sessions' recordings: MediaMTX's segments on the shared volume, joined and uploaded to `raw/`.
// Only the recordings of this worker's ingest server: the others are on another machine's volume.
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
  {
    connection: redis,
    concurrency: env.LIVE_RECORDING_CONCURRENCY,
    queue: liveRecordingQueueName(env.LIVE_INGEST_SERVER_ID),
  },
);

// Ingest refuses new sessions while the recordings volume is nearly full.
mkdirSync(env.LIVE_RECORDINGS_DIR, { recursive: true });
const stopDiskReporter = startDiskReporter({
  redis,
  directory: env.LIVE_RECORDINGS_DIR,
  minFreeBytes: env.LIVE_RECORDING_MIN_FREE_MB * 1024 * 1024,
  key: liveRecordingDiskKey(env.LIVE_INGEST_SERVER_ID),
});

const stopCapacityReporter = startCapacityReporter({ redis, workerId: internalBaseUrl(), slots });

// Session folders a restart or crash left behind, before their cleanup ran (LIVE-11).
const stopOutputSweeper = startOutputSweeper(env.LIVE_OUTPUT_DIR);

// A worker that exits leaves its FFmpeg processes behind otherwise; the sessions' jobs stall and move on.
process.once("exit", killAllFfmpeg);

announcements.start().then(
  () => {
    console.log("[live] Listening for live sessions (up to %s at once)", String(env.LIVE_MAX_STREAMS_PER_WORKER));
    console.log(stt ? `[live] Live captions through ${stt.model}` : "[live] Live captions off (no AI_STT_* settings)");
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
      stopOutputSweeper();
      await Promise.all([
        stopCapacityReporter(),
        liveWorker.close(force),
        recordingWorker.close(force),
        stopDiskReporter(),
      ]);
      // The sessions that just ended would keep their folders: their linger outlasts the grace.
      await runPendingCleanups();
    },
  },
  { label: "live", graceMs: env.SHUTDOWN_GRACE_SECONDS * 1000 },
);
