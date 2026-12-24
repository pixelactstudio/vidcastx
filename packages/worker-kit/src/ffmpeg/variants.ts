import type { FrameRate } from "./probe-output";
import { normalizeFrameRate } from "./probe-output";

/**
 * Represents a single HLS stream variant (e.g., 1080p60, 720p30).
 */
export interface StreamVariant {
  name: string;
  /**
   * The rung: the output's height, or its width for a portrait source. A
   * rung sizes the picture's short side, so a 1080 × 1920 phone clip makes a
   * 1080p rendition, not a 608 × 1080 one.
   */
  height: number;
  fps: number;
  /** `fps` as FFmpeg's `-r` takes it, exact for NTSC rates (`30000/1001`). */
  frameRate?: string;
  /** Kilobits per second. */
  bitrate: number;
  /** The source is portrait: the rung sets the width, and the height follows. */
  portrait?: boolean;
}

/** One rung of a ladder: a short-side size and its bitrate (kb/s) at up to 30 fps. */
export interface LadderRung {
  height: number;
  bitrate: number;
}

/** Every rung an operator can choose from, top to bottom. */
export const STANDARD_RUNGS: readonly LadderRung[] = [
  { height: 2160, bitrate: 15_000 },
  { height: 1440, bitrate: 9000 },
  { height: 1080, bitrate: 5000 },
  { height: 720, bitrate: 2800 },
  { height: 480, bitrate: 1400 },
  { height: 360, bitrate: 800 },
  { height: 240, bitrate: 400 },
];

/** The ladder without options: 1080p, 720p and 480p (live streams use it). */
export const DEFAULT_LADDER: readonly LadderRung[] = STANDARD_RUNGS.filter(
  (rung) => rung.height <= 1080 && rung.height >= 480,
);

export interface LadderOptions {
  /** The rungs to choose from, any order. Default `DEFAULT_LADDER`. */
  ladder?: readonly LadderRung[];
  /** No rendition above this rung, whatever the source. Default: the ladder's top. */
  maxHeight?: number;
  /** The displayed source width. With it a portrait source is sized by its width, its short side. */
  sourceWidth?: number;
}

/** Highest whole base rate: renditions up to 720p never go above it. */
const BASE_MAX_FPS = 30;
/** The high frame rate rung (720p and up) never goes above it, unless the source is faster still. */
const HIGH_MAX_FPS = 60;
/** Sources at or above this rate (48, 50, 59.94, 60…) get a high frame rate rung. */
const HIGH_FPS_THRESHOLD = 47;
/** High frame rate rungs exist from this rung up. */
const HIGH_FPS_MIN_RUNG = 720;

/**
 * Parse a ladder setting, `height:kbps` pairs separated by commas
 * (`2160:15000,1080:5000,360:800`). Throws on anything else.
 */
export function parseLadder(text: string): LadderRung[] {
  const rungs = text
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => {
      const match = /^(\d+):(\d+)$/.exec(part);
      const height = Number(match?.[1]);
      const bitrate = Number(match?.[2]);
      if (!match || height < 144 || height > 4320 || height % 2 !== 0 || bitrate < 100 || bitrate > 100_000) {
        throw new Error(`"${part}" is not a ladder rung: use height:kbps, an even height from 144 to 4320`);
      }
      return { height, bitrate };
    });
  if (rungs.length === 0) throw new Error("a ladder needs at least one rung");
  if (new Set(rungs.map((rung) => rung.height)).size !== rungs.length) {
    throw new Error("a ladder lists each height once");
  }
  return rungs.toSorted((a, b) => b.height - a.height);
}

/** Floor to an even number (H.264 yuv420p needs even dimensions), never below 2. */
function evenHeight(height: number): number {
  return Math.max(2, Math.floor(height / 2) * 2);
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function reduce(rate: FrameRate): FrameRate {
  const divisor = gcd(rate.num, rate.den);
  return { num: rate.num / divisor, den: rate.den / divisor };
}

const rateValue = (rate: FrameRate): number => rate.num / rate.den;

/**
 * The source rate divided by the smallest whole number that brings it to
 * `maxFps` or below: 50 gives 25, 60 gives 30, 59.94 gives 29.97, 48 gives
 * 24. Dropping every other frame keeps motion even; resampling 50 to 30 does not.
 */
export function divideFrameRate(source: FrameRate, maxFps: number): FrameRate {
  let divisor = 1;
  while (rateValue(source) / divisor > maxFps + 0.01) divisor++;
  return reduce({ num: source.num, den: source.den * divisor });
}

export function formatFrameRate(rate: FrameRate): string {
  return rate.den === 1 ? String(rate.num) : `${String(rate.num)}/${String(rate.den)}`;
}

function fpsMultiplier(fps: number): number {
  if (fps > HIGH_MAX_FPS) return 2.4;
  if (fps > BASE_MAX_FPS + 0.01) return 1.5;
  return 1;
}

/** The frame rates a rung gets: the base rate, plus high ones from 720p up for fast sources. */
function rungFrameRates(rungHeight: number, source: FrameRate): FrameRate[] {
  const base = divideFrameRate(source, BASE_MAX_FPS);
  const rates = [base];
  if (rungHeight < HIGH_FPS_MIN_RUNG || rateValue(source) < HIGH_FPS_THRESHOLD) return rates;
  const high = divideFrameRate(source, HIGH_MAX_FPS);
  if (rateValue(high) > rateValue(base)) rates.push(high);
  if (rateValue(source) > rateValue(high)) rates.push(reduce(source));
  return rates;
}

function variant(rung: LadderRung, rate: FrameRate, portrait: boolean, isBase: boolean): StreamVariant {
  const fps = rateValue(rate);
  const label = `${String(rung.height)}p`;
  return {
    name: isBase ? label : `${label}${String(Math.round(fps))}`,
    height: rung.height,
    fps,
    frameRate: formatFrameRate(rate),
    bitrate: Math.round(rung.bitrate * fpsMultiplier(fps)),
    portrait,
  };
}

/**
 * Generates the stream variants for a source: every rung of the ladder up to
 * the source's short side (and `maxHeight`), each at the source's rate
 * divided down to 30 fps or less, plus a high frame rate rendition from
 * 720p up when the source has one. Never upscales and never interpolates.
 * A source smaller than every rung gets one rendition at its own size.
 */
export function buildStreamVariants(
  sourceHeight: number,
  sourceFps: number | FrameRate,
  options: LadderOptions = {},
): StreamVariant[] {
  const { ladder = DEFAULT_LADDER, sourceWidth } = options;
  const rungs = ladder.toSorted((a, b) => b.height - a.height);
  const maxHeight = options.maxHeight ?? rungs[0]?.height ?? sourceHeight;
  const portrait = sourceWidth !== undefined && sourceWidth < sourceHeight;
  const shortSide = portrait ? sourceWidth : sourceHeight;
  const source = typeof sourceFps === "number" ? normalizeFrameRate(sourceFps) : sourceFps;
  const limit = Math.min(shortSide, maxHeight);

  const fitting = rungs.filter((rung) => rung.height <= limit);
  const lowest = rungs.at(-1) ?? { height: 480, bitrate: 1400 };
  const chosen = fitting.length > 0 ? fitting : [sourceSizedRung(limit, lowest)];

  return chosen.flatMap((rung) =>
    rungFrameRates(rung.height, source).map((rate, index) => variant(rung, rate, portrait, index === 0)),
  );
}

/** A source below every rung gets one at its own (even) size, its bitrate scaled by pixel count. */
function sourceSizedRung(size: number, lowest: LadderRung): LadderRung {
  const height = evenHeight(size);
  const scale = (height / lowest.height) ** 2;
  return { height, bitrate: Math.max(100, Math.round(lowest.bitrate * scale)) };
}
