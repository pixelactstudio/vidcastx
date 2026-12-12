import type { SourcePicture, ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";

import { bt709TagArgs, fitWithin, PLAIN_PICTURE, pictureFilterChain } from "@vidcastx/worker-kit/ffmpeg/filters";
import { runFfmpeg } from "@vidcastx/worker-kit/ffmpeg/run";

import type { RunLimits } from "./limits";
import { limitsFor } from "./limits";

/** The preview fits in 480 × 480 and is never upscaled. */
const PREVIEW_MAX_SIZE = 480;
export const DEFAULT_PREVIEW_SECONDS = 6;

export interface PreviewOptions {
  startSeconds?: number;
  durationSeconds?: number;
  picture?: SourcePicture;
  toneMapping?: ToneMapping;
  limits?: RunLimits;
}

/**
 * FFmpeg arguments for a short muted WebM clip for hover playback: 480 px
 * at most, 15 fps, VP9 at about 400 kb/s, small enough to autoplay-loop in a grid.
 */
export function buildPreviewArgs(inputPath: string, outputPath: string, options: PreviewOptions = {}): string[] {
  const { startSeconds = 0, durationSeconds = DEFAULT_PREVIEW_SECONDS, picture = PLAIN_PICTURE, toneMapping } = options;
  return [
    "-ss",
    String(startSeconds),
    "-i",
    inputPath,
    "-t",
    String(durationSeconds),
    "-an",
    "-sn",
    "-dn",
    "-vf",
    pictureFilterChain(picture, [fitWithin(PREVIEW_MAX_SIZE), "fps=15"], toneMapping),
    ...bt709TagArgs(picture),
    "-c:v",
    "libvpx-vp9",
    "-b:v",
    "400k",
    "-deadline",
    "realtime",
    "-cpu-used",
    "5",
    "-y",
    outputPath,
  ];
}

/** Render the hover preview; rejects with a `MediaToolError` when FFmpeg fails or runs past its limits. */
export async function generateHoverPreview(
  inputPath: string,
  outputPath: string,
  options: PreviewOptions = {},
): Promise<void> {
  await runFfmpeg(buildPreviewArgs(inputPath, outputPath, options), {
    label: "preview",
    ...(options.limits ?? limitsFor(0)),
  });
}
