import path from "node:path";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";

import { varStreamMap, variantEncodeArgs } from "@vidcastx/worker-kit/ffmpeg/encode-args";

/** Segment length in seconds; a multiple of the GOP (`GOP_SECONDS`), so every segment starts on a keyframe. */
const HLS_SEGMENT_SECONDS = 6;

export interface TranscodeArgsOptions {
  inputPath: string;
  outputDir: string;
  variants: StreamVariant[];
  hasAudio: boolean;
  /** FFmpeg video encoder, e.g. `libx264`, `h264_nvenc`. */
  encoder: string;
}

/** Builds the full FFmpeg argument list for a multi-rendition HLS (ABR) transcode. */
export function buildTranscodeArgs(options: TranscodeArgsOptions): string[] {
  const { inputPath, outputDir, variants, hasAudio, encoder } = options;
  const encode = { encoder, hasAudio, preset: "fast", constantQuality: true };

  return [
    "-i",
    inputPath,
    "-y",
    ...variants.flatMap((variant, idx) => variantEncodeArgs(variant, idx, encode)),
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
