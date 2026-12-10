import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

import { withFileSecrets } from "@vidcastx/env-files";
import { H264_ENCODERS } from "@vidcastx/worker-kit/ffmpeg/encode-args";
import { parseLadder } from "@vidcastx/worker-kit/ffmpeg/variants";
import { LOG_LEVELS } from "@vidcastx/worker-kit/logger";

/** libx264's presets, fastest to slowest. */
const X264_PRESETS = [
  "ultrafast",
  "superfast",
  "veryfast",
  "faster",
  "fast",
  "medium",
  "slow",
  "slower",
  "veryslow",
] as const;
/** Heights the ladder can be capped at (the standard rungs). */
const RUNG_HEIGHTS = ["240", "360", "480", "720", "1080", "1440", "2160"] as const;
/** Derived outputs that can be turned off; the HLS ladder and the poster are always made. */
export const OPTIONAL_OUTPUTS = ["preview", "storyboard", "audio"] as const;
export type OptionalOutput = (typeof OPTIONAL_OUTPUTS)[number];

const seconds = z.coerce.number().int().min(1);
const flag = z.enum(["true", "false"]).transform((value) => value === "true");

export const env = createEnv({
  server: {
    TRANSCODER_SECRET: z.string(),
    API_URL: z.url(),
    // The API accepts only this client ID for the transcoder; any other value fails at start-up, not on every job.
    TRANSCODER_ID: z.literal("worker-transcoder").default("worker-transcoder"),
    HW_ENCODER: z.enum(H264_ENCODERS).default("libx264"),
    // Transcodes run in parallel on this worker.
    CONCURRENT_JOBS: z.coerce.number().int().min(1).default(2),
    // Images of the image API (thumbnails at a time, animated GIF/WebP) rendered in parallel, next to the transcodes.
    IMAGE_CONCURRENT_JOBS: z.coerce.number().int().min(1).default(2),
    // How long SIGTERM waits for in-flight transcodes before exiting.
    SHUTDOWN_GRACE_SECONDS: z.coerce.number().int().min(0).default(30),
    // Port of the HTTP health endpoint (`GET /health`: 200 while the worker runs and is ready, 503 otherwise).
    HEALTH_PORT: z.coerce.number().int().min(1).max(65_535).default(4100),
    // debug, info, warn or error; JSON lines either way.
    LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),

    // --- the rendition ladder and encoding ---
    // No rendition above this height (the short side of a portrait video), whatever the source.
    TRANSCODE_MAX_HEIGHT: z.enum(RUNG_HEIGHTS).default("1080").transform(Number),
    // Optional rungs as height:kbps pairs, e.g. 2160:15000,1440:9000,1080:5000,720:2800,480:1400,360:800.
    // Unset: the standard rungs from TRANSCODE_MAX_HEIGHT down to 360p.
    TRANSCODE_LADDER: z
      .string()
      .min(1)
      .superRefine((value, ctx) => {
        try {
          parseLadder(value);
        } catch (error) {
          ctx.addIssue({ code: "custom", message: error instanceof Error ? error.message : String(error) });
        }
      })
      .optional(),
    TRANSCODE_PRESET: z.enum(X264_PRESETS).default("fast"),
    // libx264 constant quality, capped by each rung's bitrate; lower is better and bigger.
    TRANSCODE_CRF: z.coerce.number().int().min(0).max(51).default(23),
    TRANSCODE_AUDIO_BITRATE_KBPS: z.coerce.number().int().min(32).max(512).default(128),
    // HLS segment length; keyframes come every 2 seconds, so an even number.
    TRANSCODE_SEGMENT_SECONDS: z.coerce
      .number()
      .int()
      .min(2)
      .max(12)
      .refine((value) => value % 2 === 0, "must be a multiple of the 2 second keyframe interval")
      .default(6),
    // EBU R128 loudness normalisation of every rendition's audio (-16 LUFS). Off by default.
    TRANSCODE_LOUDNORM: flag.default(false),
    // Derived outputs to make, comma separated: preview, storyboard, audio (the speech track AI reads). Default all.
    TRANSCODE_OUTPUTS: z
      .string()
      .default(OPTIONAL_OUTPUTS.join(","))
      .transform((value) =>
        value
          .split(",")
          .map((item) => item.trim())
          .filter((item) => item !== ""),
      )
      .pipe(z.array(z.enum(OPTIONAL_OUTPUTS))),
    TRANSCODE_PREVIEW_SECONDS: z.coerce.number().int().min(1).max(30).default(6),
    TRANSCODE_STORYBOARD_MAX_FRAMES: z.coerce.number().int().min(10).max(2000).default(200),
    // Take the poster at this second. Unset: the most representative frame near the start, skipping fades.
    TRANSCODE_POSTER_SECONDS: z.coerce.number().min(0).optional(),

    // --- limits ---
    // An FFmpeg run whose output has not moved for this long is stopped.
    TRANSCODE_STALL_TIMEOUT_SECONDS: seconds.default(600),
    // An FFmpeg run is stopped after this many times the video's duration, plus 30 minutes.
    TRANSCODE_TIMEOUT_FACTOR: z.coerce.number().min(1).default(10),
    // Sources longer, larger or with more streams than these fail at once. 0 turns a limit off.
    TRANSCODE_MAX_DURATION_SECONDS: z.coerce.number().int().min(0).default(43_200),
    TRANSCODE_MAX_SOURCE_BYTES: z.coerce.number().int().min(0).default(0),
    TRANSCODE_MAX_PIXELS: z.coerce
      .number()
      .int()
      .min(0)
      .default(8192 * 4320),
    TRANSCODE_MAX_STREAMS: z.coerce.number().int().min(0).default(32),
    // Space a job needs in the scratch directory: the source times 2.5, plus this margin.
    TRANSCODE_MIN_FREE_MB: z.coerce.number().int().min(0).default(1024),
  },

  shared: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  },

  runtimeEnv: withFileSecrets(process.env),
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
