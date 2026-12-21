import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";

import type { EncodePass } from "./progress";

/** The tallest rendition worth having first: sharp enough to watch, quick to encode. */
const EARLY_MAX_HEIGHT = 720;

/**
 * How a ladder is split so the video plays before all of it is done: the
 * tallest rendition of at most 720p first, then the others in one run. A
 * ladder of one rendition, or a source shorter than `minSeconds` (decoding it
 * twice would cost more than the wait), is one run.
 */
export function planPasses(
  variants: readonly StreamVariant[],
  durationSeconds: number,
  minSeconds: number,
): StreamVariant[][] {
  const early = variants.find((variant) => variant.height <= EARLY_MAX_HEIGHT);
  if (variants.length < 2 || early === undefined || durationSeconds < minSeconds) return [[...variants]];
  return [[early], variants.filter((variant) => variant !== early)];
}

/** Each pass with its share of the work: the pixels it writes per second. */
export function weighPasses(passes: readonly StreamVariant[][]): EncodePass[] {
  const pixels = passes.map((pass) => pass.reduce((sum, variant) => sum + variant.height ** 2 * variant.fps, 0));
  const total = pixels.reduce((sum, value) => sum + value, 0);
  return passes.map((pass, index) => ({
    names: pass.map((variant) => variant.name),
    share: total > 0 ? (pixels[index] ?? 0) / total : 1 / passes.length,
  }));
}

/** The `#EXT-X-STREAM-INF` lines of a master playlist, by the playlist each names. */
function streamEntries(master: string): Map<string, string> {
  const lines = master.split("\n").map((line) => line.trim());
  const entries = new Map<string, string>();
  for (const [index, line] of lines.entries()) {
    const uri = lines[index + 1];
    if (line.startsWith("#EXT-X-STREAM-INF") && uri) entries.set(uri, line);
  }
  return entries;
}

/** One master playlist from those of several runs, its renditions in the ladder's order. */
export function mergeMasters(masters: readonly string[], variants: readonly StreamVariant[]): string {
  const entries = new Map(masters.flatMap((master) => [...streamEntries(master)]));
  const body = variants.flatMap((variant) => {
    const uri = `${variant.name}_playlist.m3u8`;
    const info = entries.get(uri);
    return info === undefined ? [] : [info, uri];
  });
  const version = masters.map((master) => /^#EXT-X-VERSION:\d+$/m.exec(master)?.[0]).find((line) => line !== undefined);
  return `${["#EXTM3U", ...(version === undefined ? [] : [version]), ...body].join("\n")}\n`;
}
