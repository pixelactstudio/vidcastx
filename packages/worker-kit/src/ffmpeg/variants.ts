/**
 * Represents a single HLS stream variant (e.g., 1080p60, 720p30).
 */
export interface StreamVariant {
  name: string;
  height: number;
  fps: number;
  bitrate: number;
}

/**
 * Baseline bitrates for standard 30fps viewing at maximum supported resolutions.
 * High framerates will dynamically multiply these base bitrates.
 */
const BASE_RESOLUTIONS = [
  // { namePrefix: "4K", height: 2160, baseBitrate: 15000 },
  { namePrefix: "1080p", height: 1080, baseBitrate: 5000 },
  { namePrefix: "720p", height: 720, baseBitrate: 2800 },
  { namePrefix: "480p", height: 480, baseBitrate: 1400 },
];

const LOWEST_RUNG = BASE_RESOLUTIONS.at(-1);

/** Floor to an even number (H.264 yuv420p needs even dimensions), never below 2. */
function evenHeight(height: number): number {
  return Math.max(2, Math.floor(height / 2) * 2);
}

/**
 * Sources shorter than the lowest ladder rung get a single rung at their own
 * height. Bitrate scales with pixel count relative to the lowest rung.
 */
function sourceSizedVariant(sourceHeight: number, sourceFps: number): StreamVariant {
  const height = evenHeight(sourceHeight);
  const lowest = LOWEST_RUNG ?? { height, baseBitrate: 1400 };
  const scale = (height / lowest.height) ** 2;
  return {
    name: `${height}p`,
    height,
    fps: Math.min(sourceFps, 30),
    bitrate: Math.max(100, Math.round(lowest.baseBitrate * scale)),
  };
}

/**
 * Generates an array of optimal stream variants based on the source video's constraints.
 * Never upscales (rungs above the source height are dropped) and never interpolates framerates.
 */
export function buildStreamVariants(sourceHeight: number, sourceFps: number): StreamVariant[] {
  const variants: StreamVariant[] = [];

  for (const res of BASE_RESOLUTIONS) {
    if (res.height > sourceHeight) continue;

    let targetFramerates = [Math.min(sourceFps, 30)];

    if (res.height >= 720) {
      if (sourceFps >= 58) targetFramerates.push(60);
      if (sourceFps >= 115 && sourceFps < 140) targetFramerates.push(120);
      if (sourceFps >= 140) targetFramerates.push(144);
    }

    targetFramerates = [...new Set(targetFramerates)];

    for (const fps of targetFramerates) {
      let fpsMultiplier = 1;
      if (fps > 30 && fps <= 60) fpsMultiplier = 1.5;
      if (fps > 60 && fps <= 120) fpsMultiplier = 2.4;
      if (fps > 120) fpsMultiplier = 3;

      const isHighFPS = fps > 30;
      const variantName = isHighFPS ? `${res.namePrefix}${fps}` : res.namePrefix;

      variants.push({
        name: variantName,
        height: res.height,
        fps: fps,
        bitrate: Math.round(res.baseBitrate * fpsMultiplier),
      });
    }
  }

  return variants.length > 0 ? variants : [sourceSizedVariant(sourceHeight, sourceFps)];
}
