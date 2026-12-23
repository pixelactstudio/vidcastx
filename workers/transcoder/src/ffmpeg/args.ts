import path from "node:path";
import type { SourcePicture, ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";

import {
  DEFAULT_AUDIO_BITRATE_KBPS,
  DEFAULT_CRF,
  varStreamMap,
  variantEncodeArgs,
} from "@vidcastx/worker-kit/ffmpeg/encode-args";

/** Default segment length in seconds; a multiple of the GOP (`GOP_SECONDS`), so every segment starts on a keyframe. */
export const DEFAULT_SEGMENT_SECONDS = 6;
export const DEFAULT_PRESET = "fast";

/** EBU R128 loudness normalisation: -16 LUFS integrated, -1.5 dBTP peaks, the streaming norm. */
export const LOUDNORM_FILTER = "loudnorm=I=-16:TP=-1.5:LRA=11";

export interface TranscodeArgsOptions {
  inputPath: string;
  outputDir: string;
  variants: StreamVariant[];
  hasAudio: boolean;
  /** FFmpeg video encoder, e.g. `libx264`, `h264_nvenc`. */
  encoder: string;
  preset?: string;
  crf?: number;
  audioBitrateKbps?: number;
  segmentSeconds?: number;
  picture?: SourcePicture;
  toneMapping?: ToneMapping;
  loudnorm?: boolean;
  /** A filter drawn on each rendition after scaling, such as a watermark (MKT-37). */
  overlayFilter?: (variant: StreamVariant) => string;
  /** FFmpeg's key info file: encrypt every segment with AES-128 (MKT-04). */
  keyInfoPath?: string;
  /** The master playlist's file name; default `master.m3u8`. */
  masterName?: string;
}

/** Builds the full FFmpeg argument list for a multi-rendition HLS (ABR) transcode. */
export function buildTranscodeArgs(options: TranscodeArgsOptions): string[] {
  const { inputPath, outputDir, variants, hasAudio, encoder } = options;
  const encode = {
    encoder,
    hasAudio,
    preset: options.preset ?? DEFAULT_PRESET,
    constantQuality: true,
    crf: options.crf ?? DEFAULT_CRF,
    audioBitrateKbps: options.audioBitrateKbps ?? DEFAULT_AUDIO_BITRATE_KBPS,
    ...(options.picture ? { picture: options.picture } : {}),
    ...(options.toneMapping ? { toneMapping: options.toneMapping } : {}),
    ...(options.loudnorm === true ? { audioFilter: LOUDNORM_FILTER } : {}),
    ...(options.overlayFilter ? { overlayFilter: options.overlayFilter } : {}),
  };

  return [
    "-i",
    inputPath,
    "-y",
    ...variants.flatMap((variant, idx) => variantEncodeArgs(variant, idx, encode)),
    "-f",
    "hls",
    "-hls_time",
    `${options.segmentSeconds ?? DEFAULT_SEGMENT_SECONDS}`,
    "-hls_playlist_type",
    "vod",
    ...(options.keyInfoPath === undefined ? [] : ["-hls_key_info_file", options.keyInfoPath]),
    "-hls_segment_filename",
    path.join(outputDir, "%v_segment%03d.ts"),
    "-master_pl_name",
    options.masterName ?? "master.m3u8",
    "-var_stream_map",
    varStreamMap(variants, hasAudio),
    path.join(outputDir, "%v_playlist.m3u8"),
  ];
}
