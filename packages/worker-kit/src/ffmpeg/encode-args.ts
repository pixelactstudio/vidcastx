import type { SourcePicture, ToneMapping } from "./filters";
import type { StreamVariant } from "./variants";
import { bt709TagArgs, PLAIN_PICTURE, pictureFilterChain } from "./filters";

/**
 * Keyframe spacing in seconds. On-demand segments (6 s) and live segments (2 s)
 * are both multiples of it, so every segment starts on a keyframe and the
 * renditions line up for ABR switching.
 */
export const GOP_SECONDS = 2;

/** FFmpeg H.264 encoders the workers know how to drive; an env setting outside this list fails at start-up. */
export const H264_ENCODERS = [
  "libx264",
  "h264_nvenc",
  "h264_qsv",
  "h264_vaapi",
  "h264_videotoolbox",
  "h264_amf",
] as const;

export const DEFAULT_CRF = 23;
export const DEFAULT_AUDIO_BITRATE_KBPS = 128;
/** Every rendition's audio: stereo at 48 kHz, whatever the source has (mono, 5.1…). */
const AUDIO_CHANNELS = "2";
const AUDIO_SAMPLE_RATE = "48000";

export interface VariantEncodeOptions {
  /** FFmpeg video encoder, e.g. `libx264`, `h264_nvenc`. */
  encoder: string;
  hasAudio: boolean;
  /** Encoder speed preset (`fast` on demand, faster for live, which must keep up with real time). */
  preset: string;
  /**
   * libx264 only: constant quality (`-crf`) capped by the max rate, for
   * on-demand. Live leaves it off and encodes at the variant's bitrate, which
   * keeps the output steady for viewers.
   */
  constantQuality: boolean;
  /** The CRF for `constantQuality` (default 23). */
  crf?: number;
  /** AAC bitrate per rendition (default 128). */
  audioBitrateKbps?: number;
  /** Deinterlacing and tone mapping the source needs (default: neither). */
  picture?: SourcePicture;
  toneMapping?: ToneMapping;
  /** An audio filter chain run on every rendition's audio (loudness normalisation). */
  audioFilter?: string;
  /** A filter drawn on each rendition after it is scaled (a watermark sized for that rendition). */
  overlayFilter?: (variant: StreamVariant) => string;
}

/** Frames between keyframes for a variant: `GOP_SECONDS` of video at its frame rate. */
export function gopSize(fps: number): number {
  return Math.round(GOP_SECONDS * fps);
}

/** Scale to the rung on the picture's short side: the height, or the width of a portrait source. */
export function rungScale(variant: StreamVariant): string {
  const size = String(variant.height);
  return variant.portrait === true ? `scale=${size}:-2` : `scale=-2:${size}`;
}

function audioArgs(idx: number, options: VariantEncodeOptions): string[] {
  const bitrate = options.audioBitrateKbps ?? DEFAULT_AUDIO_BITRATE_KBPS;
  // `:a:${idx}` is the idx-th audio output stream; a bare `:${idx}` would count video streams too.
  return [
    `-c:a:${idx}`,
    "aac",
    `-b:a:${idx}`,
    `${String(bitrate)}k`,
    `-ac:a:${idx}`,
    AUDIO_CHANNELS,
    `-ar:a:${idx}`,
    AUDIO_SAMPLE_RATE,
    ...(options.audioFilter === undefined ? [] : [`-filter:a:${idx}`, options.audioFilter]),
  ];
}

/**
 * The FFmpeg output options of one H.264 (+ AAC) rendition, the `idx`-th of a
 * multi-rendition HLS output. Input 0 must hold the source's video (and, with
 * `hasAudio`, its audio).
 */
export function variantEncodeArgs(variant: StreamVariant, idx: number, options: VariantEncodeOptions): string[] {
  const { encoder, hasAudio, preset, constantQuality, picture = PLAIN_PICTURE, toneMapping } = options;
  const gop = `${gopSize(variant.fps)}`;
  const args = [
    "-map",
    "0:v:0",
    ...(hasAudio ? ["-map", "0:a:0"] : []),
    `-c:v:${idx}`,
    encoder,
    `-b:v:${idx}`,
    `${variant.bitrate}k`,
    `-maxrate:v:${idx}`,
    `${Math.round(variant.bitrate * 1.05)}k`,
    `-bufsize:v:${idx}`,
    `${Math.round(variant.bitrate * 1.5)}k`,
    `-filter:v:${idx}`,
    [
      pictureFilterChain(picture, [rungScale(variant)], toneMapping),
      ...(options.overlayFilter ? [options.overlayFilter(variant)] : []),
    ].join(","),
    `-r:v:${idx}`,
    variant.frameRate ?? `${variant.fps}`,
    // 8-bit 4:2:0 is the only pixel format every browser/TV decodes for H.264.
    `-pix_fmt:v:${idx}`,
    "yuv420p",
    ...bt709TagArgs(picture, `:v:${idx}`),
    // Fixed keyframe cadence so segments and renditions line up for ABR switching.
    `-g:v:${idx}`,
    gop,
    `-keyint_min:v:${idx}`,
    gop,
    `-sc_threshold:v:${idx}`,
    "0",
    "-preset",
    preset,
  ];

  if (constantQuality && encoder === "libx264") {
    args.push("-crf", String(options.crf ?? DEFAULT_CRF));
  }

  if (hasAudio) args.push(...audioArgs(idx, options));

  return args;
}

/** `-var_stream_map` for renditions encoded with `variantEncodeArgs`: one named HLS stream per variant. */
export function varStreamMap(variants: StreamVariant[], hasAudio: boolean): string {
  return variants.map((variant, idx) => `v:${idx}${hasAudio ? `,a:${idx}` : ""},name:${variant.name}`).join(" ");
}
