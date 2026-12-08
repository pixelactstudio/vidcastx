export interface EmbedSize {
  width: number;
  height: number;
}

export interface EmbedLimits {
  maxWidth?: number | undefined;
  maxHeight?: number | undefined;
}

const DEFAULT_RATIO = { width: 16, height: 9 };
const BOX = { width: 640, height: 360 };

function parseRatio(aspectRatio: string | null): { width: number; height: number } {
  const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(aspectRatio ?? "");
  if (!match) return DEFAULT_RATIO;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return width > 0 && height > 0 ? { width, height } : DEFAULT_RATIO;
}

/**
 * The size link cards advertise for a video's embed: as large as fits in a
 * 640 by 360 box, then scaled down (never up) to the `maxWidth` and `maxHeight`
 * an oEmbed consumer asks for, keeping the video's aspect ratio.
 */
export function embedSize(aspectRatio: string | null, limits: EmbedLimits = {}): EmbedSize {
  const ratio = parseRatio(aspectRatio);
  const wide = ratio.width / ratio.height >= BOX.width / BOX.height;
  const base: EmbedSize = wide
    ? { width: BOX.width, height: (BOX.width * ratio.height) / ratio.width }
    : { width: (BOX.height * ratio.width) / ratio.height, height: BOX.height };

  const scale = Math.min(
    1,
    limits.maxWidth === undefined ? 1 : limits.maxWidth / base.width,
    limits.maxHeight === undefined ? 1 : limits.maxHeight / base.height,
  );
  return { width: Math.round(base.width * scale), height: Math.round(base.height * scale) };
}
