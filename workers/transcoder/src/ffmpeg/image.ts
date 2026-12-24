import type { SourcePicture, ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";

import { bt709TagArgs, fitWithin, pictureFilterChain } from "@vidcastx/worker-kit/ffmpeg/filters";

/**
 * The image API (API-24): a still at a chosen time, or an animated GIF/WebP
 * of a short range, resized and fitted. FFmpeg only, no image library.
 */

export type ImageFormat = "jpg" | "png" | "webp" | "gif";
export type ImageFit = "contain" | "crop" | "pad";

/** Without a size, a still fits in 1920 × 1920 and an animation is 320 wide: neither is ever upscaled. */
export const STILL_MAX_SIZE = 1920;
export const ANIMATED_DEFAULT_WIDTH = 320;
export const ANIMATED_DEFAULT_FPS = 15;
/** The longest animated range, in seconds. */
export const ANIMATED_MAX_SECONDS = 10;

export interface ImageOptions {
  inputPath: string;
  outputPath: string;
  /** Where in the input the image (or the animation) starts. */
  seekSeconds: number;
  format: ImageFormat;
  /** Set for an animation: how long it runs. */
  durationSeconds?: number;
  fps?: number;
  width?: number;
  height?: number;
  fit?: ImageFit;
  picture: SourcePicture;
  toneMapping: ToneMapping;
}

/** Scaling filters for the size asked for: one side keeps the aspect, both fit, fill or letterbox the box. */
export function sizeFilters(width: number | undefined, height: number | undefined, fit: ImageFit): string[] {
  if (width === undefined && height === undefined) return [fitWithin(STILL_MAX_SIZE)];
  if (width === undefined) return [`scale=-2:${String(height)}`];
  if (height === undefined) return [`scale=${String(width)}:-2`];
  const box = `${String(width)}:${String(height)}`;
  switch (fit) {
    case "contain": {
      return [`scale=${box}:force_original_aspect_ratio=decrease`];
    }
    case "crop": {
      return [`scale=${box}:force_original_aspect_ratio=increase`, `crop=${box}`];
    }
    case "pad": {
      return [`scale=${box}:force_original_aspect_ratio=decrease`, `pad=${box}:(ow-iw)/2:(oh-ih)/2:color=black`];
    }
  }
}

/** Encoder options of a still in each format. */
function stillArgs(format: ImageFormat): string[] {
  switch (format) {
    case "jpg": {
      return ["-q:v", "2"];
    }
    case "png": {
      return ["-c:v", "png"];
    }
    case "webp": {
      return ["-c:v", "libwebp", "-quality", "85"];
    }
    case "gif": {
      return ["-c:v", "gif"];
    }
  }
}

function stillImageArgs(options: ImageOptions): string[] {
  const { picture, toneMapping } = options;
  const chain = pictureFilterChain(
    picture,
    sizeFilters(options.width, options.height, options.fit ?? "contain"),
    toneMapping,
  );
  return [
    "-ss",
    options.seekSeconds.toFixed(3),
    "-i",
    options.inputPath,
    "-an",
    "-sn",
    "-dn",
    "-frames:v",
    "1",
    "-vf",
    chain,
    ...bt709TagArgs(picture),
    ...stillArgs(options.format),
    "-y",
    options.outputPath,
  ];
}

function animatedImageArgs(options: ImageOptions): string[] {
  const { picture, toneMapping } = options;
  const fps = options.fps ?? ANIMATED_DEFAULT_FPS;
  const width = options.width ?? (options.height === undefined ? ANIMATED_DEFAULT_WIDTH : undefined);
  const chain = pictureFilterChain(
    picture,
    [`fps=${String(fps)}`, ...sizeFilters(width, options.height, options.fit ?? "contain")],
    toneMapping,
  );
  const seconds = Math.min(ANIMATED_MAX_SECONDS, Math.max(0.1, options.durationSeconds ?? 0));
  const encode =
    options.format === "gif"
      ? // A palette made from the clip itself: far better colours than GIF's default one.
        ["-filter_complex", `[0:v:0]${chain},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse`]
      : ["-vf", chain, "-c:v", "libwebp", "-quality", "75", "-lossless", "0"];
  return [
    "-ss",
    options.seekSeconds.toFixed(3),
    "-t",
    seconds.toFixed(3),
    "-i",
    options.inputPath,
    "-an",
    "-sn",
    "-dn",
    ...encode,
    "-loop",
    "0",
    "-y",
    options.outputPath,
  ];
}

/** FFmpeg arguments for one image: a still, or an animation when `durationSeconds` is set. */
export function buildImageArgs(options: ImageOptions): string[] {
  return options.durationSeconds === undefined ? stillImageArgs(options) : animatedImageArgs(options);
}

/** Content type of each format. */
export const IMAGE_CONTENT_TYPES: Readonly<Record<ImageFormat, string>> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};
