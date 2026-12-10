import type { SourcePicture, ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";

import { rungScale } from "@vidcastx/worker-kit/ffmpeg/encode-args";
import { bt709TagArgs, pictureFilterChain } from "@vidcastx/worker-kit/ffmpeg/filters";

/** The downloadable MP4 is at most 1080p (`capped-1080p`), never upscaled. */
export const DOWNLOAD_MAX_HEIGHT = 1080;

export interface Mp4DownloadOptions {
  inputPath: string;
  outputPath: string;
  /** The source's short side: the MP4 is the smaller of it and 1080. */
  sourceShortSide: number;
  portrait: boolean;
  hasAudio: boolean;
  picture: SourcePicture;
  toneMapping: ToneMapping;
  encoder: string;
  preset: string;
  crf: number;
  audioBitrateKbps: number;
  /** Drawn after scaling: the watermark (MKT-37), so the download carries it like the stream. */
  overlayFilter?: (variant: StreamVariant) => string;
}

/**
 * A progressive MP4 for download (MKT-07): H.264 and AAC stereo, at most
 * 1080p, with the index at the front (`faststart`) so it plays while it downloads.
 */
export function buildMp4DownloadArgs(options: Mp4DownloadOptions): string[] {
  const { picture, toneMapping, encoder } = options;
  const height = Math.min(DOWNLOAD_MAX_HEIGHT, options.sourceShortSide);
  const rung: StreamVariant = { name: "download", height, fps: 30, bitrate: 0, portrait: options.portrait };
  const overlay = options.overlayFilter ? [options.overlayFilter(rung)] : [];
  return [
    "-i",
    options.inputPath,
    "-y",
    "-map",
    "0:v:0",
    ...(options.hasAudio ? ["-map", "0:a:0"] : []),
    "-sn",
    "-dn",
    "-c:v",
    encoder,
    "-vf",
    [pictureFilterChain(picture, [rungScale(rung)], toneMapping), ...overlay].join(","),
    "-pix_fmt",
    "yuv420p",
    ...bt709TagArgs(picture),
    "-preset",
    options.preset,
    ...(encoder === "libx264" ? ["-crf", String(options.crf)] : []),
    ...(options.hasAudio
      ? ["-c:a", "aac", "-b:a", `${String(options.audioBitrateKbps)}k`, "-ac", "2", "-ar", "48000"]
      : []),
    "-movflags",
    "+faststart",
    options.outputPath,
  ];
}

/** The audio alone as an M4A (AAC in MP4) for download, podcast feeds and the like. */
export function buildM4aDownloadArgs(inputPath: string, outputPath: string, audioBitrateKbps: number): string[] {
  return [
    "-i",
    inputPath,
    "-y",
    "-map",
    "0:a:0",
    "-vn",
    "-sn",
    "-dn",
    "-c:a",
    "aac",
    "-b:a",
    `${String(audioBitrateKbps)}k`,
    "-ac",
    "2",
    "-ar",
    "48000",
    "-movflags",
    "+faststart",
    outputPath,
  ];
}
