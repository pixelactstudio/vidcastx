import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { TranscodeJobData } from "@vidcastx/queue/types";
import type { SourcePicture, ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";
import type { ProbeResult } from "@vidcastx/worker-kit/ffmpeg/probe";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";
import type { Logger } from "@vidcastx/worker-kit/logger";
import type { Job } from "bullmq";

import { downloadToPath, headObject, uploadFile } from "@vidcastx/storage";
import { MediaToolError } from "@vidcastx/worker-kit/ffmpeg/run";
import { startHeartbeat } from "@vidcastx/worker-kit/heartbeat";

import type { RunLimits } from "./ffmpeg/limits";
import type { TranscoderSettings } from "./settings";
import { notifyApiStatus, notifyApiStoryboard } from "./api";
import { classifyFailure, errorForQueue, reportFailure } from "./failure";
import {
  AUDIO_CONTENT_TYPE,
  audioStorageKey,
  extractAudio,
  generateHoverPreview,
  generatePoster,
  probeVideo,
  runFFmpegTranscode,
  thumbnailOffsetSeconds,
} from "./ffmpeg";
import { detectToneMapping } from "./ffmpeg/capabilities";
import { limitsFor } from "./ffmpeg/limits";
import { planRenditions } from "./ffmpeg/transcode";
import { prepareWatermark } from "./ffmpeg/watermark";
import { checkSource, checkSourceSize } from "./guardrails";
import { playlistDurationSeconds } from "./hls";
import { Liveness } from "./liveness";
import { logger } from "./log";
import { downloadProgress, transcodeProgress, uploadProgress } from "./progress";
import { assertScratchSpace } from "./scratch";
import { settingsFromEnv } from "./settings";
import { createStoryboard } from "./storyboard";
import { isSupersededReport } from "./superseded";
import { jobWorkspacePath } from "./workspace";

/** What a finished job returns to BullMQ. */
export type TranscodeJobResult =
  | { status: "success"; playbackUrl: string }
  | { status: "storyboard"; storyboardKey: string }
  | { status: "superseded" };

interface TranscodeProcessorOptions {
  /** How often a running job tells the API it is alive. Defaults to the production interval. */
  heartbeatIntervalMs?: number;
  /** The operator's settings; defaults to the environment's. Tests change one at a time. */
  settings?: TranscoderSettings;
}

/** A BullMQ processor for transcode jobs. Production uses `processTranscodeJob`; tests shorten the heartbeat. */
export function createTranscodeProcessor({ heartbeatIntervalMs, settings }: TranscodeProcessorOptions = {}) {
  return (job: Job<TranscodeJobData>): Promise<TranscodeJobResult> => {
    const resolved = settings ?? settingsFromEnv();
    return job.data.kind === "storyboard"
      ? backfillStoryboard(job, resolved)
      : transcodeVideo(job, resolved, heartbeatIntervalMs);
  };
}

export const processTranscodeJob = createTranscodeProcessor();

/** Stands in for the heartbeat's `stop` until the heartbeat has started. */
const noHeartbeat = (): Promise<void> => Promise.resolve();

/** Progress is logged at most once per this many percent, at debug level. */
const PROGRESS_LOG_STEP = 10;

function jobLogger(job: Job<TranscodeJobData>): Logger {
  return logger.child({ jobId: job.id, videoId: job.data.videoId, orgId: job.data.orgId });
}

/** How this machine's FFmpeg tone-maps HDR; asked only when a source needs it. */
async function toneMappingFor(probe: ProbeResult, log: Logger): Promise<ToneMapping> {
  if (probe.hdr === null) return "zscale";
  return detectToneMapping(() => {
    log.warn("this FFmpeg has no zscale/tonemap (zimg); HDR sources are converted without tone mapping");
  });
}

/** Start from an empty scratch directory: an earlier attempt of the same job may have left files. */
async function freshWorkspace(directory: string): Promise<void> {
  await fsp.rm(directory, { recursive: true, force: true });
  await fsp.mkdir(directory, { recursive: true });
}

async function removeWorkspace(directory: string, log: Logger): Promise<void> {
  try {
    await fsp.rm(directory, { recursive: true, force: true });
  } catch (error) {
    log.error("could not remove the scratch directory", { error });
  }
}

/** Check the source's size and the scratch space, then download it while the heartbeat watches it grow. */
async function downloadSource(
  s3InputKey: string,
  inputPath: string,
  settings: TranscoderSettings,
  liveness: Liveness,
): Promise<void> {
  const source = await headObject(s3InputKey);
  if (source) {
    checkSourceSize(source.size, settings.source);
    await assertScratchSpace(path.dirname(inputPath), source.size, settings.source.minFreeBytes);
  }
  liveness.watch(inputPath);
  try {
    await downloadToPath(s3InputKey, inputPath);
  } finally {
    liveness.watch(undefined);
  }
}

/** The duration to report: the probe's, or for a file that does not say, what the top rendition plays. */
async function playedDuration(probe: ProbeResult, outputDir: string, top: StreamVariant | undefined): Promise<number> {
  if (probe.durationKnown || !top) return probe.duration;
  return playlistDurationSeconds(await fsp.readFile(path.join(outputDir, `${top.name}_playlist.m3u8`), "utf8"));
}

/** Upload the HLS ladder, every playlist and segment, under `processed/{orgId}/{videoId}/`. */
async function uploadLadder(job: Job<TranscodeJobData>, outputDir: string, liveness: Liveness): Promise<string> {
  const { orgId, videoId } = job.data;
  const outputFiles = await fsp.readdir(outputDir);
  let uploadedCount = 0;
  for (const fileName of outputFiles) {
    const contentType = fileName.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/MP2T";
    await uploadFile(
      `processed/${orgId}/${videoId}/${fileName}`,
      fs.createReadStream(path.join(outputDir, fileName)),
      contentType,
    );
    uploadedCount++;
    liveness.tick();
    await job.updateProgress(uploadProgress(uploadedCount, outputFiles.length));
  }
  return `processed/${orgId}/${videoId}/master.m3u8`;
}

interface DerivedContext {
  job: Job<TranscodeJobData>;
  inputPath: string;
  workspace: string;
  duration: number;
  hasAudio: boolean;
  picture: SourcePicture;
  toneMapping: ToneMapping;
  limits: RunLimits;
  settings: TranscoderSettings;
  log: Logger;
}

/** Keys of the derived outputs that were made; each is best effort and never fails the job. */
interface DerivedKeys {
  thumbnailKey?: string;
  previewKey?: string;
  audioKey?: string;
  storyboardKey?: string;
}

/** Run one best-effort output: its key when it worked, `undefined` (and a logged error) when not. */
async function bestEffort(name: string, log: Logger, make: () => Promise<string>): Promise<string | undefined> {
  try {
    return await make();
  } catch (error) {
    log.error(`${name} failed; the video is published without it`, {
      error,
      stderr: error instanceof MediaToolError ? error.stderrTail : undefined,
    });
    return undefined;
  }
}

async function makePoster(context: DerivedContext): Promise<string> {
  const { job, inputPath, workspace, duration, picture, toneMapping, limits, settings } = context;
  const { orgId, videoId } = job.data;
  const posterPath = path.join(workspace, "poster.jpg");
  const fixed = settings.posterSeconds;
  const exact = fixed !== undefined && (duration <= 0 || fixed < duration);
  await generatePoster(inputPath, posterPath, {
    atSeconds: exact ? fixed : thumbnailOffsetSeconds(duration),
    exact,
    picture,
    toneMapping,
    limits,
  });
  const key = `thumbnails/${orgId}/${videoId}.jpg`;
  await uploadFile(key, fs.createReadStream(posterPath), "image/jpeg");
  return key;
}

async function makePreview(context: DerivedContext): Promise<string> {
  const { job, inputPath, workspace, duration, picture, toneMapping, limits, settings } = context;
  const { orgId, videoId } = job.data;
  const previewPath = path.join(workspace, "preview.webm");
  await generateHoverPreview(inputPath, previewPath, {
    startSeconds: thumbnailOffsetSeconds(duration),
    durationSeconds: settings.previewSeconds,
    picture,
    toneMapping,
    limits,
  });
  const key = `previews/${orgId}/${videoId}.webm`;
  await uploadFile(key, fs.createReadStream(previewPath), "video/webm");
  return key;
}

async function makeSpeechTrack(context: DerivedContext): Promise<string> {
  const { job, inputPath, workspace, limits } = context;
  const audioPath = path.join(workspace, "audio.mp3");
  const key = audioStorageKey(job.data.orgId, job.data.videoId);
  await extractAudio(inputPath, audioPath, limits);
  await uploadFile(key, fs.createReadStream(audioPath), AUDIO_CONTENT_TYPE);
  return key;
}

function makeStoryboard(context: DerivedContext): Promise<string> {
  const { job, inputPath, workspace, duration, picture, toneMapping, limits, settings } = context;
  return createStoryboard({
    orgId: job.data.orgId,
    videoId: job.data.videoId,
    inputPath,
    jobWorkspace: workspace,
    durationSeconds: duration,
    picture,
    toneMapping,
    maxFrames: settings.storyboardMaxFrames,
    limits,
  });
}

/** Poster (always), hover preview, speech track and storyboard (as TRANSCODE_OUTPUTS says). */
async function renderDerivedOutputs(context: DerivedContext): Promise<DerivedKeys> {
  const { outputs } = context.settings;
  const { log } = context;
  const [thumbnailKey, previewKey] = await Promise.all([
    bestEffort("poster", log, () => makePoster(context)),
    outputs.has("preview") ? bestEffort("hover preview", log, () => makePreview(context)) : undefined,
  ]);
  const audioKey =
    outputs.has("audio") && context.hasAudio
      ? await bestEffort("speech track", log, () => makeSpeechTrack(context))
      : undefined;
  const storyboardKey = outputs.has("storyboard")
    ? await bestEffort("storyboard", log, () => makeStoryboard(context))
    : undefined;
  return { thumbnailKey, previewKey, audioKey, storyboardKey };
}

/** Logs FFmpeg's progress at debug level, once per `PROGRESS_LOG_STEP` percent. */
function progressLogger(log: Logger): (percent: number) => void {
  let logged = -1;
  return (percent) => {
    const step = Math.floor(percent / PROGRESS_LOG_STEP);
    if (step <= logged) return;
    logged = step;
    log.debug("transcode progress", { percent });
  };
}

function logFailure(log: Logger, message: string, error: unknown): void {
  const { code, permanent } = classifyFailure(error);
  log.error(message, {
    code,
    permanent,
    error,
    stderr: error instanceof MediaToolError ? error.stderrTail : undefined,
  });
}

/**
 * Transcode one video: download the source, render the HLS ladder, poster,
 * hover preview and speech track, upload them and report each step to the API.
 */
async function transcodeVideo(
  job: Job<TranscodeJobData>,
  settings: TranscoderSettings,
  heartbeatIntervalMs?: number,
): Promise<TranscodeJobResult> {
  const { videoId, s3InputKey } = job.data;
  const log = jobLogger(job);
  const startedAt = Date.now();
  log.info("transcode started");

  // A unique temporary workspace for this specific job (not per video: duplicate jobs must not collide)
  const jobWorkspace = jobWorkspacePath(os.tmpdir(), job.id);
  const inputPath = path.join(jobWorkspace, "source-video.mp4");
  const outputDir = path.join(jobWorkspace, "output_hls");
  const liveness = new Liveness();
  let stopHeartbeat = noHeartbeat;

  try {
    await notifyApiStatus(videoId, "processing");
    // A long transcode must keep touching the video, or the API's reaper re-queues it as abandoned. A job whose
    // work stops moving stops beating, so the reaper can take back a video stuck behind a hung run.
    stopHeartbeat = startHeartbeat(
      () => notifyApiStatus(videoId, "processing", undefined, { retry: false }),
      heartbeatIntervalMs,
      () => liveness.moved(),
    );
    await freshWorkspace(jobWorkspace);
    await fsp.mkdir(outputDir, { recursive: true });

    await job.updateProgress(downloadProgress());
    await downloadSource(s3InputKey, inputPath, settings, liveness);

    const probe = await probeVideo(inputPath);
    checkSource(probe, settings.source);
    const toneMapping = await toneMappingFor(probe, log);
    const picture: SourcePicture = { interlaced: probe.interlaced, hdr: probe.hdr };
    const variants = planRenditions(probe, settings.encoding);
    log.info("transcoding", {
      width: probe.width,
      height: probe.height,
      fps: probe.fps,
      durationSeconds: probe.duration,
      hdr: probe.hdr,
      toneMapping: probe.hdr === null ? undefined : toneMapping,
      interlaced: probe.interlaced,
      renditions: variants.map((variant) => variant.name),
    });

    const limits: RunLimits = {
      ...limitsFor(probe.duration, settings.limits),
      onProgress: () => {
        liveness.tick();
      },
    };
    const logProgress = progressLogger(log);
    const overlayFilter = job.data.watermark ? await prepareWatermark(job.data.watermark, jobWorkspace) : undefined;
    await runFFmpegTranscode({
      inputPath,
      outputDir,
      probe,
      variants,
      encoding: settings.encoding,
      toneMapping,
      limits,
      ...(overlayFilter ? { overlayFilter } : {}),
      onProgress: (percent) => {
        logProgress(percent);
        void job.updateProgress(transcodeProgress(percent));
      },
    });

    const [top] = variants;
    const duration = await playedDuration(probe, outputDir, top);
    const playbackKey = await uploadLadder(job, outputDir, liveness);
    const derived = await renderDerivedOutputs({
      job,
      inputPath,
      workspace: jobWorkspace,
      duration,
      hasAudio: probe.hasAudio,
      picture,
      toneMapping,
      limits: {
        ...limitsFor(duration, settings.limits),
        onProgress: () => {
          liveness.tick();
        },
      },
      settings,
      log,
    });

    // A beat landing after this report would set the ready video back to processing.
    await stopHeartbeat();
    await notifyApiStatus(videoId, "ready", {
      playbackKey,
      ...derived,
      duration: Math.round(duration),
      // What plays at best, not what was uploaded: a 4K source capped at 1080p reports 1080p.
      resolution: `${String(top?.height ?? probe.height)}p`,
    });

    await job.updateProgress(100);
    const wallSeconds = (Date.now() - startedAt) / 1000;
    log.info("transcode finished", {
      wallSeconds,
      mediaSeconds: duration,
      speed: wallSeconds > 0 ? Number((duration / wallSeconds).toFixed(2)) : undefined,
    });
    return { status: "success", playbackUrl: playbackKey };
  } catch (error: unknown) {
    await stopHeartbeat();
    if (isSupersededReport(error)) {
      // The API moved the video on (re-queued, finished by another job, or deleted): retrying cannot help.
      log.warn("superseded: the API no longer expects a report for this video; stopping");
      return { status: "superseded" };
    }
    logFailure(log, "transcode failed", error);

    // Only the final attempt (or a permanent failure) marks the video failed; earlier ones leave it `processing`.
    await reportFailure(job, error, (errorReason) => notifyApiStatus(videoId, "failed", { errorReason }));

    throw errorForQueue(error);
  } finally {
    await stopHeartbeat();
    await removeWorkspace(jobWorkspace, log);
  }
}

/**
 * Storyboard-only job for a video that is already ready (`POST /v1/videos/:id/storyboard`):
 * download the kept source, render the storyboard and record it. The video's
 * status is never touched; a failure fails only this job, which BullMQ retries.
 */
async function backfillStoryboard(
  job: Job<TranscodeJobData>,
  settings: TranscoderSettings,
): Promise<TranscodeJobResult> {
  const { videoId, orgId, s3InputKey } = job.data;
  const log = jobLogger(job);
  log.info("storyboard backfill started");
  const jobWorkspace = jobWorkspacePath(os.tmpdir(), job.id);
  const inputPath = path.join(jobWorkspace, "source-video.mp4");

  try {
    await freshWorkspace(jobWorkspace);
    await downloadSource(s3InputKey, inputPath, settings, new Liveness());
    await job.updateProgress(downloadProgress());
    const probe = await probeVideo(inputPath);
    const storyboardKey = await createStoryboard({
      orgId,
      videoId,
      inputPath,
      jobWorkspace,
      durationSeconds: probe.duration,
      picture: { interlaced: probe.interlaced, hdr: probe.hdr },
      toneMapping: await toneMappingFor(probe, log),
      maxFrames: settings.storyboardMaxFrames,
      limits: limitsFor(probe.duration, settings.limits),
    });
    await notifyApiStoryboard(videoId, storyboardKey);
    await job.updateProgress(100);
    return { status: "storyboard", storyboardKey };
  } catch (error: unknown) {
    if (isSupersededReport(error)) {
      log.warn("superseded: the video is no longer ready or is gone; stopping");
      return { status: "superseded" };
    }
    logFailure(log, "storyboard failed", error);
    throw errorForQueue(error);
  } finally {
    await removeWorkspace(jobWorkspace, log);
  }
}
