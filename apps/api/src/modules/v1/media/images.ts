import { createHash } from "node:crypto";
import type { VideoImageJobData } from "@vidcastx/queue/types";
import { objectStorage } from "@server/lib/object-storage";

import { videoImageQueue } from "@vidcastx/queue";
import { videoImageJobId } from "@vidcastx/queue/types";

import { imagesPrefix } from "./keys";

/** Largest side of a still, in pixels. */
export const STILL_MAX_SIDE = 1920;
/** Largest side of an animated image, in pixels: a GIF grows fast. */
export const ANIMATED_MAX_SIDE = 640;
/** Longest animated range, in seconds. */
export const ANIMATED_MAX_SECONDS = 10;
const ANIMATED_DEFAULT_SECONDS = 5;

export type StillFormat = "jpg" | "png" | "webp";
export type AnimatedFormat = "gif" | "webp";
export type ImageFit = "contain" | "crop" | "pad";

/** A still at `time` (API-24). */
export interface StillRequest {
  kind: "still";
  format: StillFormat;
  time: number;
  width?: number;
  height?: number;
  fit?: ImageFit;
}

/** An animated range `start` to `end`. */
export interface AnimatedRequest {
  kind: "animated";
  format: AnimatedFormat;
  start?: number;
  end?: number;
  width?: number;
  height?: number;
  fps?: number;
}

export type ImageRequest = StillRequest | AnimatedRequest;

/** What a video offers to render from. */
export interface ImageSource {
  orgId: string;
  storageId: string;
  duration: number | null;
  hasVideo: boolean;
  encrypted: boolean;
  sourceKey: string | null;
  playlistKey: string | undefined;
  /** Changes when the video is transcoded again, so a cached image never outlives its frames. */
  playlistVersion: string | null;
}

/** Seconds to a tenth: nearby requests share one image. */
function tenth(seconds: number): number {
  return Math.round(seconds * 10) / 10;
}

/** Clamp a time into the video, a frame before its end. */
function inside(seconds: number, duration: number | null): number {
  const end = duration === null ? Number.POSITIVE_INFINITY : Math.max(duration - 0.1, 0);
  return Math.min(Math.max(tenth(seconds), 0), end);
}

export type ImagePlan =
  | { ok: true; job: VideoImageJobData; hash: string; contentType: string }
  | { ok: false; code: 400 | 404 | 409; error: string };

const CONTENT_TYPES: Record<VideoImageJobData["format"], string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

/** The animated range asked for, clamped to the video and to `ANIMATED_MAX_SECONDS`. */
function animatedRange(request: AnimatedRequest, duration: number | null) {
  const start = inside(request.start ?? 0, duration);
  const wanted = request.end === undefined ? start + ANIMATED_DEFAULT_SECONDS : tenth(request.end);
  const end = Math.min(wanted, start + ANIMATED_MAX_SECONDS, duration ?? Number.POSITIVE_INFINITY);
  return { start, end };
}

/**
 * The render job for an image request, with its cache hash: the same
 * request on the same transcode always names the same file. Frames come
 * from the HLS ladder; an encrypted video's come from its kept source, so
 * one whose source is gone cannot be rendered (409). An audio-only video
 * has no frames (404).
 */
export function planImage(source: ImageSource, request: ImageRequest): ImagePlan {
  if (!source.hasVideo) return { ok: false, code: 404, error: "An audio-only video has no images" };
  if (!source.playlistKey || source.playlistVersion === null) {
    return { ok: false, code: 404, error: "The video has no renditions" };
  }
  if (source.encrypted && source.sourceKey === null) {
    return { ok: false, code: 409, error: "An encrypted video's images need its source file, which was deleted" };
  }
  const base = {
    sourceKey: source.encrypted ? source.sourceKey : null,
    playlistKey: source.playlistKey,
    format: request.format,
    ...(request.width === undefined ? {} : { width: request.width }),
    ...(request.height === undefined ? {} : { height: request.height }),
  };
  let shape: Omit<VideoImageJobData, "sourceKey" | "playlistKey" | "outputKey" | "format" | "width" | "height">;
  if (request.kind === "still") {
    shape = { kind: "still", time: inside(request.time, source.duration), fit: request.fit ?? "contain" };
  } else {
    const { start, end } = animatedRange(request, source.duration);
    if (end - start < 0.5) return { ok: false, code: 400, error: "The range is shorter than half a second" };
    shape = { kind: "animated", time: start, end, fps: request.fps ?? 15 };
  }
  const hash = createHash("sha256")
    .update(JSON.stringify({ ...shape, format: request.format, width: request.width, height: request.height }))
    .update(`\n${source.playlistVersion}`)
    .digest("hex")
    .slice(0, 32);
  const outputKey = `${imagesPrefix(source.orgId, source.storageId)}${hash}.${request.format}`;
  return { ok: true, job: { ...base, ...shape, outputKey }, hash, contentType: CONTENT_TYPES[request.format] };
}

/** Where a render stands, as far as the queue knows. */
export type RenderState = "pending" | "failed" | "gone";

/** Queues renders and reads their state. Swappable so tests need no BullMQ or worker. */
export interface ImageRenderer {
  enqueue: (job: VideoImageJobData, jobId: string) => Promise<void>;
  state: (jobId: string) => Promise<RenderState>;
}

const bullMqRenderer: ImageRenderer = {
  async enqueue(job, jobId) {
    // The same job id while one is waiting or running: concurrent requests render once.
    await videoImageQueue.add(job.kind, job, { jobId });
  },
  async state(jobId) {
    const job = await videoImageQueue.getJob(jobId);
    if (!job) return "gone";
    return (await job.isFailed()) ? "failed" : "pending";
  },
};

let renderer: ImageRenderer = bullMqRenderer;

/** Test seam: replace the queue and worker. */
export function setImageRenderer(next: ImageRenderer): void {
  renderer = next;
}

/** How long a request waits for its render before answering 503 (the next request finds it done). */
export const imageSettings = { waitMs: 30_000, pollMs: 250 };

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export type RenderedImage = { ok: true; url: string } | { ok: false; code: 429 | 502 | 503; error: string };

/**
 * A presigned URL of the planned image: the cached file, or a fresh render
 * the worker makes while this waits (polling storage) at most
 * `imageSettings.waitMs`. `mayRender` is asked before a render only (a
 * rate limit): a cached image is always served.
 */
export async function renderedImageUrl(
  plan: Extract<ImagePlan, { ok: true }>,
  mayRender: () => Promise<boolean>,
): Promise<RenderedImage> {
  const storage = objectStorage();
  if (await storage.objectExists(plan.job.outputKey)) {
    return { ok: true, url: await storage.signedGetUrl(plan.job.outputKey) };
  }
  if (!(await mayRender())) return { ok: false, code: 429, error: "Too many new images; try again in a minute" };
  const jobId = videoImageJobId(plan.hash);
  await renderer.enqueue(plan.job, jobId);
  const deadline = Date.now() + imageSettings.waitMs;
  while (Date.now() < deadline) {
    await pause(imageSettings.pollMs);
    if (await storage.objectExists(plan.job.outputKey)) {
      return { ok: true, url: await storage.signedGetUrl(plan.job.outputKey) };
    }
    if ((await renderer.state(jobId)) === "failed") {
      return { ok: false, code: 502, error: "The image could not be rendered" };
    }
  }
  return { ok: false, code: 503, error: "The image is still being rendered; try again shortly" };
}
