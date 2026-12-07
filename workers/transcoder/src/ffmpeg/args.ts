import path from "node:path";

import type { StreamVariant } from "./variants";

/** Keyframe spacing in seconds. Must divide `HLS_SEGMENT_SECONDS` so every segment starts on a keyframe. */
const GOP_SECONDS = 2;
const HLS_SEGMENT_SECONDS = 6;

export interface TranscodeArgsOptions {
  inputPath: string;
  outputDir: string;
  variants: StreamVariant[];
  hasAudio: boolean;
  /** FFmpeg video encoder, e.g. `libx264`, `h264_nvenc`. */
  encoder: string;
}

/** Frames between keyframes for a variant: `GOP_SECONDS` of video at its frame rate. */
function gopSize(fps: number): number {
  return Math.round(GOP_SECONDS * fps);
}

function variantArgs(variant: StreamVariant, idx: number, { encoder, hasAudio }: TranscodeArgsOptions): string[] {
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
    "fast",
  ];

  if (encoder === "libx264") {
    args.push("-crf", "23");
  }

  if (hasAudio) {
    args.push(`-c:a:${idx}`, "aac", `-b:a:${idx}`, "128k", `-ac:${idx}`, "2");
  }

  return args;
}

function varStreamMap(variants: StreamVariant[], hasAudio: boolean): string {
  return variants.map((variant, idx) => `v:${idx}${hasAudio ? `,a:${idx}` : ""},name:${variant.name}`).join(" ");
}

/** Builds the full FFmpeg argument list for a multi-rendition HLS (ABR) transcode. */
export function buildTranscodeArgs(options: TranscodeArgsOptions): string[] {
  const { inputPath, outputDir, variants, hasAudio } = options;

  return [
    "-i",
    inputPath,
    "-y",
    ...variants.flatMap((variant, idx) => variantArgs(variant, idx, options)),
    "-f",
    "hls",
    "-hls_time",
    `${HLS_SEGMENT_SECONDS}`,
    "-hls_playlist_type",
    "vod",
    "-hls_segment_filename",
    path.join(outputDir, "%v_segment%03d.ts"),
    "-master_pl_name",
    "master.m3u8",
    "-var_stream_map",
    varStreamMap(variants, hasAudio),
    path.join(outputDir, "%v_playlist.m3u8"),
  ];
}
