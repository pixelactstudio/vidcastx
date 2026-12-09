import type { StreamVariant } from "./variants";

/**
 * Keyframe spacing in seconds. On-demand segments (6 s) and live segments (2 s)
 * are both multiples of it, so every segment starts on a keyframe and the
 * renditions line up for ABR switching.
 */
export const GOP_SECONDS = 2;

export interface VariantEncodeOptions {
  /** FFmpeg video encoder, e.g. `libx264`, `h264_nvenc`. */
  encoder: string;
  hasAudio: boolean;
  /** Encoder speed preset (`fast` on demand, faster for live, which must keep up with real time). */
  preset: string;
  /**
   * libx264 only: constant quality (`-crf 23`) capped by the max rate, for
   * on-demand. Live leaves it off and encodes at the variant's bitrate, which
   * keeps the output steady for viewers.
   */
  constantQuality: boolean;
}

/** Frames between keyframes for a variant: `GOP_SECONDS` of video at its frame rate. */
export function gopSize(fps: number): number {
  return Math.round(GOP_SECONDS * fps);
}

/**
 * The FFmpeg output options of one H.264 (+ AAC) rendition, the `idx`-th of a
 * multi-rendition HLS output. Input 0 must hold the source's video (and, with
 * `hasAudio`, its audio).
 */
export function variantEncodeArgs(variant: StreamVariant, idx: number, options: VariantEncodeOptions): string[] {
  const { encoder, hasAudio, preset, constantQuality } = options;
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
    `scale=-2:${variant.height}`,
    `-r:v:${idx}`,
    `${variant.fps}`,
    // 8-bit 4:2:0 is the only pixel format every browser/TV decodes for H.264.
    `-pix_fmt:v:${idx}`,
    "yuv420p",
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
    args.push("-crf", "23");
  }

  if (hasAudio) {
    args.push(`-c:a:${idx}`, "aac", `-b:a:${idx}`, "128k", `-ac:${idx}`, "2");
  }

  return args;
}

/** `-var_stream_map` for renditions encoded with `variantEncodeArgs`: one named HLS stream per variant. */
export function varStreamMap(variants: StreamVariant[], hasAudio: boolean): string {
  return variants.map((variant, idx) => `v:${idx}${hasAudio ? `,a:${idx}` : ""},name:${variant.name}`).join(" ");
}
