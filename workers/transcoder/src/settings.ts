import type { EncodingPreset } from "@vidcastx/queue/types";
import type { LadderRung } from "@vidcastx/worker-kit/ffmpeg/variants";

import { parseLadder, STANDARD_RUNGS } from "@vidcastx/worker-kit/ffmpeg/variants";

import type { OptionalOutput } from "./env";
import type { LimitSettings } from "./ffmpeg/limits";
import type { EncodingSettings } from "./ffmpeg/transcode";
import type { SourceLimits } from "./guardrails";
import { env } from "./env";

/** The lowest standard rung in the default ladder: 360p, for slow mobile connections. */
const DEFAULT_LOWEST_RUNG = 360;

/** Below a minute the whole ladder is done about as fast as its first rendition. */
const EARLY_PLAYBACK_MIN_SECONDS = 60;

/** What a preset does to the operator's encoding: a CRF step (lower looks better) and a factor on every rung's bitrate. */
const PRESET_CHANGES: Record<EncodingPreset, { crf: number; bitrate: number }> = {
  economy: { crf: 4, bitrate: 0.7 },
  standard: { crf: 0, bitrate: 1 },
  high: { crf: -3, bitrate: 1.4 },
};

const MAX_CRF = 51;

/** The operator's encoding with a video's quality tier applied. */
export function withPreset(encoding: EncodingSettings, preset: EncodingPreset): EncodingSettings {
  const change = PRESET_CHANGES[preset];
  return {
    ...encoding,
    crf: Math.min(MAX_CRF, Math.max(0, encoding.crf + change.crf)),
    ladder: encoding.ladder.map((rung) => ({ ...rung, bitrate: Math.round(rung.bitrate * change.bitrate) })),
  };
}

/** Everything about a transcode the operator sets through the environment. */
export interface TranscoderSettings {
  encoding: EncodingSettings;
  outputs: ReadonlySet<OptionalOutput>;
  previewSeconds: number;
  storyboardMaxFrames: number;
  /** An operator's fixed poster time; unset picks a representative frame near the start. */
  posterSeconds: number | undefined;
  /** A source at least this long gets its 720p rendition first, so it plays before the whole ladder is done. */
  earlyPlaybackMinSeconds: number;
  limits: LimitSettings;
  source: SourceLimits;
}

/**
 * The rungs to choose from: TRANSCODE_LADDER when set, else the standard
 * rungs down to 360p. `buildStreamVariants` caps them at TRANSCODE_MAX_HEIGHT
 * and at the source.
 */
export function transcodeLadder(ladderText: string | undefined): LadderRung[] {
  if (ladderText !== undefined) return parseLadder(ladderText);
  return STANDARD_RUNGS.filter((rung) => rung.height >= DEFAULT_LOWEST_RUNG);
}

export function settingsFromEnv(): TranscoderSettings {
  return {
    encoding: {
      encoder: env.HW_ENCODER,
      preset: env.TRANSCODE_PRESET,
      crf: env.TRANSCODE_CRF,
      audioBitrateKbps: env.TRANSCODE_AUDIO_BITRATE_KBPS,
      segmentSeconds: env.TRANSCODE_SEGMENT_SECONDS,
      ladder: transcodeLadder(env.TRANSCODE_LADDER),
      maxHeight: env.TRANSCODE_MAX_HEIGHT,
      loudnorm: env.TRANSCODE_LOUDNORM,
    },
    outputs: new Set(env.TRANSCODE_OUTPUTS),
    previewSeconds: env.TRANSCODE_PREVIEW_SECONDS,
    storyboardMaxFrames: env.TRANSCODE_STORYBOARD_MAX_FRAMES,
    posterSeconds: env.TRANSCODE_POSTER_SECONDS,
    earlyPlaybackMinSeconds: EARLY_PLAYBACK_MIN_SECONDS,
    limits: {
      stallTimeoutSeconds: env.TRANSCODE_STALL_TIMEOUT_SECONDS,
      timeoutFactor: env.TRANSCODE_TIMEOUT_FACTOR,
    },
    source: {
      maxDurationSeconds: env.TRANSCODE_MAX_DURATION_SECONDS,
      maxSourceBytes: env.TRANSCODE_MAX_SOURCE_BYTES,
      maxPixels: env.TRANSCODE_MAX_PIXELS,
      maxStreams: env.TRANSCODE_MAX_STREAMS,
      minFreeBytes: env.TRANSCODE_MIN_FREE_MB * 1_048_576,
    },
  };
}
