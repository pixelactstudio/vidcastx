import type { ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";
import type { ProbeResult } from "@vidcastx/worker-kit/ffmpeg/probe";
import type { LadderRung, StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";

import { runFfmpeg } from "@vidcastx/worker-kit/ffmpeg/run";
import { buildStreamVariants } from "@vidcastx/worker-kit/ffmpeg/variants";

import type { RunLimits } from "./limits";
import { buildTranscodeArgs } from "./args";

/** How the ladder is encoded: the operator's settings (TRANSCODE_*, HW_ENCODER). */
export interface EncodingSettings {
  /** FFmpeg video encoder, `libx264` (CPU) or a hardware one such as `h264_nvenc`. */
  encoder: string;
  preset: string;
  crf: number;
  audioBitrateKbps: number;
  segmentSeconds: number;
  ladder: readonly LadderRung[];
  maxHeight: number;
  loudnorm: boolean;
}

/**
 * The renditions a source gets: the ladder up to its short side and
 * `maxHeight` (the video's or organization's choice, else the operator's),
 * at its own frame rate. An audio-only source gets none.
 */
export function planRenditions(
  probe: ProbeResult,
  encoding: Pick<EncodingSettings, "ladder" | "maxHeight">,
  maxHeight: number = encoding.maxHeight,
) {
  if (!probe.hasVideo) return [];
  return buildStreamVariants(probe.height, probe.frameRate, {
    ladder: encoding.ladder,
    maxHeight,
    sourceWidth: probe.width,
  });
}

/** Media seconds done as a percentage of the duration, 0-99 (100 is for a finished run). */
export function progressPercent(seconds: number, durationSeconds: number): number | undefined {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return undefined;
  return Math.min(99, Math.max(0, Math.round((seconds / durationSeconds) * 100)));
}

interface TranscodeOptions {
  inputPath: string;
  outputDir: string;
  probe: ProbeResult;
  variants: StreamVariant[];
  encoding: EncodingSettings;
  toneMapping: ToneMapping;
  limits: RunLimits;
  onProgress?: (percent: number) => void;
  /** Drawn on each rendition after scaling: the watermark (MKT-37). */
  overlayFilter?: (variant: StreamVariant) => string;
  keyInfoPath?: string;
  /** The master playlist's file name; default `master.m3u8`. */
  masterName?: string;
}

/**
 * Runs FFmpeg once to encode every rendition into an HLS ladder in
 * `outputDir`, with FFmpeg writing the master playlist.
 */
export async function runFFmpegTranscode(options: TranscodeOptions): Promise<void> {
  const { inputPath, outputDir, probe, variants, encoding, toneMapping, limits, onProgress } = options;
  const args = buildTranscodeArgs({
    inputPath,
    outputDir,
    variants,
    hasAudio: probe.hasAudio,
    encoder: encoding.encoder,
    preset: encoding.preset,
    crf: encoding.crf,
    audioBitrateKbps: encoding.audioBitrateKbps,
    segmentSeconds: encoding.segmentSeconds,
    picture: { interlaced: probe.interlaced, hdr: probe.hdr },
    toneMapping,
    loudnorm: encoding.loudnorm,
    ...(options.overlayFilter ? { overlayFilter: options.overlayFilter } : {}),
    ...(options.keyInfoPath === undefined ? {} : { keyInfoPath: options.keyInfoPath }),
    ...(options.masterName === undefined ? {} : { masterName: options.masterName }),
  });

  await runFfmpeg(args, {
    label: "transcode",
    ...limits,
    onProgress: (seconds) => {
      limits.onProgress?.(seconds);
      const percent = progressPercent(seconds, probe.duration);
      if (percent !== undefined) onProgress?.(percent);
    },
  });
  onProgress?.(100);
}
