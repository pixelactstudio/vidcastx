import type { SourcePicture, ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";

import { bt709TagArgs, fitWithin, PLAIN_PICTURE, pictureFilterChain } from "@vidcastx/worker-kit/ffmpeg/filters";
import { runFfmpeg } from "@vidcastx/worker-kit/ffmpeg/run";

import type { RunLimits } from "./limits";
import { limitsFor } from "./limits";

/** The poster fits in 1280 × 1280 and is never upscaled. */
export const POSTER_MAX_SIZE = 1280;
/** Seconds searched for a representative frame. */
const SEARCH_WINDOW_SECONDS = 10;
/** Frames per second looked at while searching; few, so a 4K source costs little. */
const SEARCH_FPS = 2;

export interface PosterOptions {
  /** The second to take the poster at, or where the search window starts. Default 0. */
  atSeconds?: number;
  /**
   * Take exactly the frame at `atSeconds` (an operator's poster time). Without
   * it, the most representative frame of the next 10 seconds is taken, so a
   * fade from black or a one-second slate does not become the thumbnail.
   */
  exact?: boolean;
  picture?: SourcePicture;
  toneMapping?: ToneMapping;
  limits?: RunLimits;
}

/** FFmpeg arguments for the poster JPEG. */
export function buildPosterArgs(inputPath: string, outputPath: string, options: PosterOptions = {}): string[] {
  const { atSeconds = 0, exact = false, picture = PLAIN_PICTURE, toneMapping } = options;
  const sample = exact ? [] : [`fps=${String(SEARCH_FPS)}`];
  const chain = pictureFilterChain(picture, [...sample, fitWithin(POSTER_MAX_SIZE)], toneMapping);
  const pick = exact ? "" : `,thumbnail=n=${String(SEARCH_FPS * SEARCH_WINDOW_SECONDS)}`;
  return [
    "-ss",
    String(atSeconds),
    ...(exact ? [] : ["-t", String(SEARCH_WINDOW_SECONDS)]),
    "-i",
    inputPath,
    "-an",
    "-sn",
    "-dn",
    "-frames:v",
    "1",
    "-vf",
    `${chain}${pick}`,
    ...bt709TagArgs(picture),
    "-q:v",
    "3",
    "-y",
    outputPath,
  ];
}

/** Render the poster; rejects with a `MediaToolError` when FFmpeg fails or runs past its limits. */
export async function generatePoster(
  inputPath: string,
  outputPath: string,
  options: PosterOptions = {},
): Promise<void> {
  await runFfmpeg(buildPosterArgs(inputPath, outputPath, options), {
    label: "poster",
    ...(options.limits ?? limitsFor(0)),
  });
}
