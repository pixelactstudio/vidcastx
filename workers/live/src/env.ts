import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

import { withFileSecrets } from "@vidcastx/env-files";
import { DEFAULT_INGEST_SERVER_ID } from "@vidcastx/queue/types";
import { H264_ENCODERS } from "@vidcastx/worker-kit/ffmpeg/encode-args";

const port = z.coerce.number().int().min(1).max(65_535);

export const env = createEnv({
  server: {
    API_URL: z.url(),
    // Client ID and secret for /api/internal/token: `worker-live` with the API's LIVE_WORKER_SECRET (or TRANSCODER_SECRET
    // when unset). The API accepts only `worker-live`, so any other ID fails at start-up instead of on every report.
    LIVE_WORKER_ID: z.literal("worker-live").default("worker-live"),
    LIVE_WORKER_SECRET: z.string().min(1),
    // MediaMTX lets the user `live-worker` read streams with this secret (and nobody else).
    LIVE_READ_SECRET: z.string().min(1),
    MEDIAMTX_HOST: z.string().min(1),
    MEDIAMTX_RTSP_PORT: port.default(8554),
    // MediaMTX's HLS server: low-latency sessions check their LL-HLS there (with LIVE_READ_SECRET).
    MEDIAMTX_HLS_PORT: port.default(8888),
    // Live sessions this worker runs at once (each one is an FFmpeg process).
    LIVE_MAX_STREAMS_PER_WORKER: z.coerce.number().int().min(1).default(4),
    // FFmpeg video encoder for standard mode: libx264 (CPU), or h264_nvenc, h264_vaapi, h264_qsv…
    HW_ENCODER: z.enum(H264_ENCODERS).default("libx264"),
    // x264 preset of standard mode: faster presets use less CPU per stream, slower ones look better.
    LIVE_PRESET: z.enum(["ultrafast", "superfast", "veryfast", "faster", "fast", "medium"]).default("veryfast"),
    // The tallest rendition standard mode encodes (e.g. 720): a 1080p input gets 720p and below. Unset: the input's.
    LIVE_MAX_HEIGHT: z.coerce.number().int().min(144).max(4320).optional(),
    // One port for GET /health and the internal playlists and segments (GET /live/<stream id>/index.m3u8).
    LIVE_HTTP_PORT: port.default(4200),
    // The address other services (the API) reach this worker at, registered in Redis per stream.
    LIVE_INTERNAL_URL: z
      .url()
      .transform((url) => url.replace(/\/+$/, ""))
      .optional(),
    // Where the live HLS windows are written: a few MB per stream, or bitrate x window for a DVR stream
    // (a 6 Mb/s stream with a 4 h DVR window keeps about 11 GB).
    LIVE_OUTPUT_DIR: z.string().min(1).default(path.join(tmpdir(), "vidcastx-live")),
    // Where MediaMTX records live streams (fMP4 segments): a volume shared with MediaMTX.
    // Joined recordings wait here for their upload too.
    LIVE_RECORDINGS_DIR: z.string().min(1).default(path.join(tmpdir(), "vidcastx-recordings")),
    // Ingest refuses new live sessions while the recordings volume has less free space than this.
    LIVE_RECORDING_MIN_FREE_MB: z.coerce.number().int().min(0).default(2048),
    // The ingest server (its ID in the API's LIVE_INGEST_SERVERS) whose MediaMTX shares the recordings
    // volume with this worker: it saves that server's recordings only. Unset: the default server.
    LIVE_INGEST_SERVER_ID: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{0,31}$/)
      .default(DEFAULT_INGEST_SERVER_ID),
    // Recordings this worker joins and uploads at once.
    LIVE_RECORDING_CONCURRENCY: z.coerce.number().int().min(1).default(2),
    // Live captions (L12): the same speech-to-text provider as the API's AI pipeline. On when a key or
    // a base URL is set; OpenAI's API and whisper-1 unless told otherwise.
    AI_STT_BASE_URL: z.url().optional(),
    AI_STT_API_KEY: z.string().min(1).optional(),
    AI_STT_MODEL: z.string().min(1).optional(),
    // How long SIGTERM waits before exiting; running sessions then move to another worker.
    SHUTDOWN_GRACE_SECONDS: z.coerce.number().int().min(0).default(10),
  },

  shared: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  },

  runtimeEnv: withFileSecrets(process.env),
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});

/** This worker's internal base URL: LIVE_INTERNAL_URL, or its host name on the HTTP port. */
export function internalBaseUrl(): string {
  return env.LIVE_INTERNAL_URL ?? `http://${hostname()}:${String(env.LIVE_HTTP_PORT)}`;
}
