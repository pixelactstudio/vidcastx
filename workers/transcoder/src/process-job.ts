import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ExtraCodec, TranscodeJobData, TranscodeOutputOptions } from "@vidcastx/queue/types";
import type { SourcePicture, ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";
import type { ProbeResult } from "@vidcastx/worker-kit/ffmpeg/probe";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";
import type { Logger } from "@vidcastx/worker-kit/logger";
import type { Job } from "bullmq";
import { UnrecoverableError } from "bullmq";

import { downloadToPath, headObject, uploadFile } from "@vidcastx/storage";
import { MediaToolError, runFfmpeg } from "@vidcastx/worker-kit/ffmpeg/run";
import { startHeartbeat } from "@vidcastx/worker-kit/heartbeat";

import type { ReportedAudioTrack, ReportedStaticRendition } from "./api";
import type { RunLimits } from "./ffmpeg/limits";
import type { MediaContext } from "./media-outputs";
import type { JobProgress } from "./progress";
import type { TranscoderSettings } from "./settings";
import {
  notifyApiAudioTrack,
  notifyApiStaticRenditions,
  notifyApiStatus,
  notifyApiStoryboard,
  notifyApiTranscode,
} from "./api";
import { renderCodecLadders } from "./codec-ladders";
import { mergeMasters, planPasses, weighPasses } from "./early-playback";
import { createHlsKey } from "./encryption";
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
import { LOUDNORM_FILTER } from "./ffmpeg/args";
import { AUDIO_ONLY_RENDITION, buildUploadedTrackArgs } from "./ffmpeg/audio-hls";
import { detectToneMapping, ffmpegVersion } from "./ffmpeg/capabilities";
import { limitsFor } from "./ffmpeg/limits";
import { planRenditions } from "./ffmpeg/transcode";
import { prepareWatermark } from "./ffmpeg/watermark";
import { checkSource, checkSourceSize } from "./guardrails";
import { ladderContentType, playlistDurationSeconds } from "./hls";
import { note } from "./job-log";
import { Liveness } from "./liveness";
import { logger } from "./log";
import {
  cutClip,
  makeWaveformPoster,
  renderSourceAudioTracks,
  renderStaticRenditions,
  runAudioLadder,
} from "./media-outputs";
import { downloadProgress, encodeProgress, uploadProgress } from "./progress";
import { assertScratchSpace } from "./scratch";
import { settingsFromEnv, withPreset } from "./settings";
import { createStoryboard } from "./storyboard";
import { isSupersededReport } from "./superseded";
import { jobWorkspacePath } from "./workspace";

/** What a finished job returns to BullMQ. */
export type TranscodeJobResult =
  | { status: "success"; playbackUrl: string }
  | { status: "storyboard"; storyboardKey: string }
  | { status: "static_renditions"; ready: number }
  | { status: "audio_track"; playlistKey: string | null }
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
    switch (job.data.kind) {
      case "storyboard": {
        return backfillStoryboard(job, resolved);
      }
      case "static_renditions": {
        return backfillStaticRenditions(job, resolved);
      }
      case "audio_track": {
        return packageAudioTrack(job, resolved);
      }
      case "transcode":
      case undefined: {
        return transcodeVideo(job, resolved, heartbeatIntervalMs);
      }
    }
  };
}

export const processTranscodeJob = createTranscodeProcessor();

/** Stands in for the heartbeat's `stop` until the heartbeat has started. */
const noHeartbeat = (): Promise<void> => Promise.resolve();

/** Probe options of every job here: an audio-only source is a valid input (TX-30). */
const AUDIO_ONLY = { allowAudioOnly: true } as const;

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

/**
 * A clip's own source (MKT-28): cut from its parent's source on the first
 * attempt and stored at `s3InputKey`, so a retry downloads the cut instead
 * of cutting again. Any other video downloads its source.
 */
async function obtainSource(
  job: Job<TranscodeJobData>,
  inputPath: string,
  settings: TranscoderSettings,
  liveness: Liveness,
): Promise<void> {
  const { clip, s3InputKey } = job.data;
  if (clip === undefined || (await headObject(s3InputKey)) !== null) {
    await downloadSource(s3InputKey, inputPath, settings, liveness);
    return;
  }
  const parentPath = path.join(path.dirname(inputPath), "parent-source");
  await downloadSource(clip.sourceKey, parentPath, settings, liveness);
  const parent = await probeVideo(parentPath, [], undefined, AUDIO_ONLY);
  await cutClip(parentPath, inputPath, clip, parent, {
    ...limitsFor(clip.end - clip.start, settings.limits),
    onProgress: () => {
      liveness.tick();
    },
  });
  await fsp.rm(parentPath, { force: true });
  await uploadFile(s3InputKey, fs.createReadStream(inputPath), "video/mp4");
}

/** The duration to report: the probe's, or for a file that does not say, what the top playlist plays. */
async function playedDuration(probe: ProbeResult, outputDir: string, topPlaylist: string): Promise<number> {
  if (probe.durationKnown) return probe.duration;
  return playlistDurationSeconds(await fsp.readFile(path.join(outputDir, topPlaylist), "utf8"));
}

/** Upload every file of `directory` under `prefix/`, each with its ladder content type. */
async function uploadFolder(
  directory: string,
  prefix: string,
  onUploaded?: (done: number, total: number) => Promise<void>,
): Promise<void> {
  const files = await fsp.readdir(directory);
  let done = 0;
  for (const fileName of files) {
    await uploadFile(
      `${prefix}/${fileName}`,
      fs.createReadStream(path.join(directory, fileName)),
      ladderContentType(fileName),
    );
    done++;
    await onUploaded?.(done, files.length);
  }
}

/** Upload the HLS ladder, every playlist and segment, under `processed/{orgId}/{videoId}/`. */
async function uploadLadder(
  job: Job<TranscodeJobData>,
  outputDir: string,
  liveness: Liveness,
  variants: readonly StreamVariant[],
): Promise<string> {
  const prefix = processedPrefix(job);
  const renditions = Object.fromEntries(variants.map((variant) => [variant.name, 100]));
  await uploadFolder(outputDir, prefix, async (done, total) => {
    liveness.tick();
    await job.updateProgress({ percent: uploadProgress(done, total), renditions } satisfies JobProgress);
  });
  return `${prefix}/master.m3u8`;
}

function processedPrefix(job: Job<TranscodeJobData>): string {
  return `processed/${job.data.orgId}/${job.data.videoId}`;
}

interface DerivedContext {
  job: Job<TranscodeJobData>;
  inputPath: string;
  workspace: string;
  duration: number;
  hasAudio: boolean;
  /** False for an audio-only source: a waveform poster, and no preview or storyboard. */
  hasVideo: boolean;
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

/** An audio-only source: its waveform as the poster, and the speech track. */
async function renderAudioOnlyOutputs(context: DerivedContext): Promise<DerivedKeys> {
  const { job, inputPath, workspace, limits, log } = context;
  const thumbnailKey = await bestEffort("waveform poster", log, () =>
    makeWaveformPoster({ orgId: job.data.orgId, videoId: job.data.videoId, inputPath, workspace, limits }),
  );
  const audioKey = context.settings.outputs.has("audio")
    ? await bestEffort("speech track", log, () => makeSpeechTrack(context))
    : undefined;
  return { thumbnailKey, audioKey };
}

/** Poster (always), hover preview, speech track and storyboard (as TRANSCODE_OUTPUTS says). */
async function renderDerivedOutputs(context: DerivedContext): Promise<DerivedKeys> {
  if (!context.hasVideo) return renderAudioOnlyOutputs(context);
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

/** What the ladder step made: the H.264 renditions (none for audio-only) and the playlist that plays longest. */
interface LadderResult {
  variants: StreamVariant[];
  topPlaylist: string;
}

interface LadderStep {
  job: Job<TranscodeJobData>;
  probe: ProbeResult;
  inputPath: string;
  outputDir: string;
  encoding: TranscoderSettings["encoding"];
  maxHeight: number;
  toneMapping: ToneMapping;
  limits: RunLimits;
  keyInfoPath: string | undefined;
  /** The watermark (MKT-37), drawn on every rendition and download. */
  overlayFilter: ((variant: StreamVariant) => string) | undefined;
  /** Shortest source whose 720p rendition is made first (`TranscoderSettings`). */
  earlyPlaybackMinSeconds: number;
  liveness: Liveness;
  log: Logger;
}

/**
 * Upload the renditions made so far and tell the API, so the video plays while
 * the rest of the ladder is encoded. The full ladder replaces the master
 * playlist later. Best effort: without it the video plays when it is ready.
 */
async function publishEarly({ job, outputDir, probe, liveness, log }: LadderStep): Promise<void> {
  const prefix = processedPrefix(job);
  try {
    await uploadFolder(outputDir, prefix, () => {
      liveness.tick();
      return Promise.resolve();
    });
  } catch (error) {
    log.error("could not upload the first rendition; the video plays once the whole ladder is done", { error });
    return;
  }
  await notifyApiTranscode(job.data.videoId, {
    playbackKey: `${prefix}/master.m3u8`,
    ...(probe.durationKnown ? { duration: Math.round(probe.duration) } : {}),
  });
  await note(job, "The first rendition is uploaded: the video plays from now on");
}

/** Encode the H.264 ladder, or the single AAC rendition of an audio-only source (TX-30). */
async function encodeLadder(step: LadderStep): Promise<LadderResult> {
  const { job, probe, inputPath, outputDir, encoding, toneMapping, limits, keyInfoPath, log } = step;
  const encrypted = keyInfoPath === undefined ? {} : { keyInfoPath };
  if (!probe.hasVideo) {
    log.info("transcoding audio only", { durationSeconds: probe.duration, tracks: probe.audioStreams.length });
    await runAudioLadder(step, outputDir, {
      ...encrypted,
      ...(encoding.loudnorm ? { audioFilter: LOUDNORM_FILTER } : {}),
    });
    return { variants: [], topPlaylist: `${AUDIO_ONLY_RENDITION}_playlist.m3u8` };
  }
  const variants = planRenditions(probe, encoding, step.maxHeight);
  log.info("transcoding", {
    width: probe.width,
    height: probe.height,
    fps: probe.fps,
    durationSeconds: probe.duration,
    hdr: probe.hdr,
    toneMapping: probe.hdr === null ? undefined : toneMapping,
    interlaced: probe.interlaced,
    renditions: variants.map((variant) => variant.name),
    encrypted: keyInfoPath !== undefined,
  });
  await notifyApiTranscode(job.data.videoId, { renditions: variants.map((variant) => variant.name) });
  // An encrypted ladder plays only once its key is stored, which the ready report does: no early start.
  const passes =
    keyInfoPath === undefined ? planPasses(variants, probe.duration, step.earlyPlaybackMinSeconds) : [variants];
  const shares = weighPasses(passes);
  const masterPath = path.join(outputDir, "master.m3u8");
  const masters: string[] = [];
  for (const [index, pass] of passes.entries()) {
    const names = pass.map((variant) => variant.name).join(", ");
    await note(job, `Encoding ${names}`);
    const logProgress = progressLogger(log);
    await runFFmpegTranscode({
      inputPath,
      outputDir,
      probe,
      variants: pass,
      encoding,
      toneMapping,
      limits,
      ...encrypted,
      ...(step.overlayFilter ? { overlayFilter: step.overlayFilter } : {}),
      onProgress: (percent) => {
        logProgress(percent);
        void job.updateProgress(encodeProgress(shares, index, percent));
      },
    });
    await note(job, `Encoded ${names}`);
    masters.push(await fsp.readFile(masterPath, "utf8"));
    if (index < passes.length - 1) await publishEarly(step);
  }
  if (passes.length > 1) await fsp.writeFile(masterPath, mergeMasters(masters, variants));
  const [top] = variants;
  return { variants, topPlaylist: `${top?.name ?? ""}_playlist.m3u8` };
}

/** The extra codec ladders asked for (MKT-08); none with encryption, which covers the H.264 ladder only. */
async function encodeExtraCodecs(
  step: LadderStep,
  variants: StreamVariant[],
  codecs: readonly ExtraCodec[],
): Promise<ExtraCodec[]> {
  if (codecs.length === 0) return [];
  if (step.keyInfoPath !== undefined) {
    step.log.warn("extra codec ladders are skipped for an encrypted video", { codecs });
    return [];
  }
  return renderCodecLadders(
    {
      inputPath: step.inputPath,
      outputDir: step.outputDir,
      probe: step.probe,
      variants,
      encoding: step.encoding,
      limits: step.limits,
      log: step.log,
      ...(step.overlayFilter ? { overlayFilter: step.overlayFilter } : {}),
    },
    codecs,
  );
}

/** The ready report's media fields beyond the keys: tracks, downloads, key and codecs, each only when there is one. */
function mediaReport(details: {
  probe: ProbeResult;
  top: StreamVariant | undefined;
  audioTracks: ReportedAudioTrack[];
  staticRenditions: ReportedStaticRendition[];
  keyHex: string | undefined;
  codecs: ExtraCodec[];
}) {
  const { probe, top } = details;
  return {
    hasVideo: probe.hasVideo,
    // What plays at best, not what was uploaded: a 4K source capped at 1080p reports 1080p.
    ...(probe.hasVideo ? { resolution: `${String(top?.height ?? probe.height)}p` } : {}),
    ...(details.audioTracks.length > 0 ? { audioTracks: details.audioTracks } : {}),
    ...(details.staticRenditions.length > 0 ? { staticRenditions: details.staticRenditions } : {}),
    ...(details.keyHex === undefined ? {} : { encryptionKey: details.keyHex }),
    ...(details.codecs.length > 0 ? { codecs: details.codecs } : {}),
  };
}

/** The operator's settings with this video's poster time (MKT-44 replace keeps it, the API sends it). */
function withPosterTime(settings: TranscoderSettings, output: TranscodeOutputOptions): TranscoderSettings {
  return output.posterSeconds === undefined ? settings : { ...settings, posterSeconds: output.posterSeconds };
}

/** Tell the API what the source is and which worker has it, and note it in the job's log. */
async function reportSource(job: Job<TranscodeJobData>, probe: ProbeResult, inputPath: string): Promise<void> {
  const { size } = await fsp.stat(inputPath);
  const version = await ffmpegVersion();
  await notifyApiTranscode(job.data.videoId, {
    worker: os.hostname(),
    ...(version === null ? {} : { ffmpegVersion: version }),
    source: { codec: probe.codec, width: probe.width, height: probe.height, fps: probe.fps, bytes: size },
  });
  const picture = probe.hasVideo
    ? ` ${String(probe.width)}x${String(probe.height)} at ${probe.fps.toFixed(2)} fps`
    : "";
  await note(job, `Source: ${probe.codec ?? "unknown codec"}${picture}, ${String(Math.round(probe.duration))} s`);
}

/**
 * Transcode one video: download the source (or cut a clip's from its
 * parent), render the HLS ladder with its extra codecs and audio tracks, the
 * poster, hover preview, speech track and downloads, upload them and report
 * each step to the API.
 */
async function transcodeVideo(
  job: Job<TranscodeJobData>,
  settings: TranscoderSettings,
  heartbeatIntervalMs?: number,
): Promise<TranscodeJobResult> {
  const { videoId, orgId } = job.data;
  const output = job.data.output ?? {};
  const encoding = withPreset(settings.encoding, output.preset ?? "standard");
  const log = jobLogger(job);
  const startedAt = Date.now();
  log.info("transcode started", { output });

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
    await note(job, `Attempt ${String(job.attemptsMade + 1)} on ${os.hostname()}: downloading the source`);
    await obtainSource(job, inputPath, settings, liveness);

    const probe = await probeVideo(inputPath, [], undefined, AUDIO_ONLY);
    checkSource(probe, settings.source);
    await reportSource(job, probe, inputPath);
    const toneMapping = await toneMappingFor(probe, log);
    const picture: SourcePicture = { interlaced: probe.interlaced, hdr: probe.hdr };
    const hlsKey = output.encrypt === true ? await createHlsKey(jobWorkspace) : undefined;

    const limits: RunLimits = {
      ...limitsFor(probe.duration, settings.limits),
      onProgress: () => {
        liveness.tick();
      },
    };
    const overlayFilter = job.data.watermark ? await prepareWatermark(job.data.watermark, jobWorkspace) : undefined;
    const step: LadderStep = {
      job,
      probe,
      inputPath,
      outputDir,
      encoding,
      maxHeight: output.maxHeight ?? settings.encoding.maxHeight,
      toneMapping,
      limits,
      keyInfoPath: hlsKey?.infoPath,
      overlayFilter,
      earlyPlaybackMinSeconds: settings.earlyPlaybackMinSeconds,
      liveness,
      log,
    };
    const { variants, topPlaylist } = await encodeLadder(step);
    const codecs = await encodeExtraCodecs(step, variants, output.codecs ?? []);
    const media: MediaContext = {
      orgId,
      videoId,
      inputPath,
      workspace: jobWorkspace,
      probe,
      encoding,
      limits,
      log,
    };
    const audioTracks = await renderSourceAudioTracks(media, outputDir, processedPrefix(job), hlsKey?.infoPath);

    const duration = await playedDuration(probe, outputDir, topPlaylist);
    await note(job, "Uploading the renditions");
    const playbackKey = await uploadLadder(job, outputDir, liveness, variants);
    await note(job, "Making the poster, preview and storyboard");
    const derivedLimits: RunLimits = {
      ...limitsFor(duration, settings.limits),
      onProgress: () => {
        liveness.tick();
      },
    };
    const derived = await renderDerivedOutputs({
      job,
      inputPath,
      workspace: jobWorkspace,
      duration,
      hasAudio: probe.hasAudio,
      hasVideo: probe.hasVideo,
      picture,
      toneMapping,
      limits: derivedLimits,
      settings: withPosterTime(settings, output),
      log,
    });
    const staticRenditions = await renderStaticRenditions(
      { ...media, limits: derivedLimits, ...(overlayFilter ? { overlayFilter } : {}) },
      output.staticRenditions ?? [],
      toneMapping,
    );

    // A beat landing after this report would set the ready video back to processing.
    await stopHeartbeat();
    await notifyApiStatus(videoId, "ready", {
      playbackKey,
      ...derived,
      duration: Math.round(duration),
      ...mediaReport({ probe, top: variants[0], audioTracks, staticRenditions, keyHex: hlsKey?.keyHex, codecs }),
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
    await note(job, `Failed: ${classifyFailure(error).code}`);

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

/**
 * Downloads-only job for a ready video whose downloads were turned on later
 * (MKT-07): download the kept source, render the MP4/M4A asked for and
 * record them. The video's status is never touched.
 */
async function backfillStaticRenditions(
  job: Job<TranscodeJobData>,
  settings: TranscoderSettings,
): Promise<TranscodeJobResult> {
  const { videoId, orgId, s3InputKey } = job.data;
  const log = jobLogger(job);
  const names = job.data.output?.staticRenditions ?? [];
  log.info("downloads started", { names });
  const jobWorkspace = jobWorkspacePath(os.tmpdir(), job.id);
  const inputPath = path.join(jobWorkspace, "source-video.mp4");

  try {
    await freshWorkspace(jobWorkspace);
    await downloadSource(s3InputKey, inputPath, settings, new Liveness());
    await job.updateProgress(downloadProgress());
    const probe = await probeVideo(inputPath, [], undefined, AUDIO_ONLY);
    const overlayFilter = job.data.watermark ? await prepareWatermark(job.data.watermark, jobWorkspace) : undefined;
    const renditions = await renderStaticRenditions(
      {
        orgId,
        videoId,
        inputPath,
        workspace: jobWorkspace,
        probe,
        encoding: settings.encoding,
        limits: limitsFor(probe.duration, settings.limits),
        log,
        ...(overlayFilter ? { overlayFilter } : {}),
      },
      names,
      await toneMappingFor(probe, log),
    );
    await notifyApiStaticRenditions(videoId, renditions);
    await job.updateProgress(100);
    return { status: "static_renditions", ready: renditions.filter((entry) => entry.status === "ready").length };
  } catch (error: unknown) {
    if (isSupersededReport(error)) {
      log.warn("superseded: the video is no longer ready or is gone; stopping");
      return { status: "superseded" };
    }
    logFailure(log, "downloads failed", error);
    // On the last attempt the API is told, so the downloads stop showing as being prepared.
    await reportFailure(job, error, () =>
      notifyApiStaticRenditions(
        videoId,
        names.map((name) => ({ name, status: "failed" })),
      ),
    );
    throw errorForQueue(error);
  } finally {
    await removeWorkspace(jobWorkspace, log);
  }
}

/**
 * Package one uploaded alternate audio track (MKT-09): its first audio
 * stream as an AAC HLS playlist under the track's folder, then report it.
 * A file with no sound fails the track at once; the video is never touched.
 */
async function packageAudioTrack(
  job: Job<TranscodeJobData>,
  settings: TranscoderSettings,
): Promise<TranscodeJobResult> {
  const { videoId, audioTrack } = job.data;
  if (audioTrack === undefined) throw new UnrecoverableError("an audio_track job without its track");
  const log = jobLogger(job).child({ trackId: audioTrack.trackId });
  const jobWorkspace = jobWorkspacePath(os.tmpdir(), job.id);
  const inputPath = path.join(jobWorkspace, "track-source");
  const outputDir = path.join(jobWorkspace, "track_hls");
  const { encoding } = settings;

  try {
    await freshWorkspace(jobWorkspace);
    await fsp.mkdir(outputDir, { recursive: true });
    await downloadSource(audioTrack.uploadKey, inputPath, settings, new Liveness());
    const probe = await probeVideo(inputPath, [], undefined, AUDIO_ONLY);
    if (!probe.hasAudio) {
      log.warn("the uploaded audio track has no sound");
      await notifyApiAudioTrack(videoId, audioTrack.trackId, {
        status: "failed",
        errorReason: "no_audio_stream: The file has no audio track",
      });
      return { status: "audio_track", playlistKey: null };
    }
    await runFfmpeg(buildUploadedTrackArgs(inputPath, outputDir, encoding.audioBitrateKbps, encoding.segmentSeconds), {
      label: "audio track",
      ...limitsFor(probe.duration, settings.limits),
    });
    await uploadFolder(outputDir, audioTrack.outputPrefix);
    const playlistKey = `${audioTrack.outputPrefix}/playlist.m3u8`;
    // Packaged as stereo, like every other audio rendition.
    await notifyApiAudioTrack(videoId, audioTrack.trackId, { status: "ready", playlistKey, channels: 2 });
    return { status: "audio_track", playlistKey };
  } catch (error: unknown) {
    if (isSupersededReport(error)) {
      log.warn("superseded: the video or track is gone; stopping");
      return { status: "superseded" };
    }
    logFailure(log, "audio track failed", error);
    await reportFailure(job, error, (errorReason) =>
      notifyApiAudioTrack(videoId, audioTrack.trackId, { status: "failed", errorReason }),
    );
    throw errorForQueue(error);
  } finally {
    await removeWorkspace(jobWorkspace, log);
  }
}
