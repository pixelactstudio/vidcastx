import { existsSync } from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { TranscodeWatermark, WatermarkPosition } from "@vidcastx/queue/types";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";

/** Fonts tried in order; the first one present is used. Debian's ffmpeg package pulls in DejaVu through fontconfig. */
const FONT_CANDIDATES = [
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
];

/** The text's height as a share of the rendition's short side: readable on a phone, small on a TV. */
const FONT_SHARE = 0.045;
const MIN_FONT_PX = 12;

/** Paths go into the filter unquoted: only characters FFmpeg's filter syntax leaves alone. */
const SAFE_PATH = /^[\w./-]+$/;

/** Where the text's top-left corner goes, as drawtext expressions, `margin` pixels from the edges. */
function placement(position: WatermarkPosition, margin: number): { x: string; y: string } {
  const m = String(margin);
  switch (position) {
    case "top-left": {
      return { x: m, y: m };
    }
    case "top-right": {
      return { x: `w-tw-${m}`, y: m };
    }
    case "bottom-left": {
      return { x: m, y: `h-th-${m}` };
    }
    case "bottom-right": {
      return { x: `w-tw-${m}`, y: `h-th-${m}` };
    }
    case "center": {
      return { x: "(w-tw)/2", y: "(h-th)/2" };
    }
  }
}

/** The first font file this machine has, or undefined to let fontconfig choose. */
export function watermarkFont(candidates: readonly string[] = FONT_CANDIDATES): string | undefined {
  return candidates.find((candidate) => existsSync(candidate));
}

function safePath(value: string): string {
  if (!SAFE_PATH.test(value)) throw new Error(`watermark path has characters FFmpeg filters would read: ${value}`);
  return value;
}

/** The font size for a rendition, from its short side (`height` is the short side for portrait sources too). */
export function watermarkFontSize(variant: Pick<StreamVariant, "height">): number {
  return Math.max(MIN_FONT_PX, Math.round(variant.height * FONT_SHARE));
}

/**
 * A `drawtext` filter that burns the watermark into one rendition. The text
 * is read from `textFile` with expansion off, so nothing in it is parsed:
 * no escaping, and `%{...}` stays literal.
 */
export function watermarkFilter(
  watermark: Pick<TranscodeWatermark, "position" | "opacity">,
  variant: Pick<StreamVariant, "height">,
  textFile: string,
  fontFile?: string,
): string {
  const size = watermarkFontSize(variant);
  const margin = Math.max(8, Math.round(size * 0.8));
  const alpha = (Math.min(100, Math.max(10, watermark.opacity)) / 100).toFixed(2);
  const { x, y } = placement(watermark.position, margin);
  const options = [
    ...(fontFile ? [`fontfile=${safePath(fontFile)}`] : []),
    `textfile=${safePath(textFile)}`,
    "expansion=none",
    `fontsize=${String(size)}`,
    "fontcolor=white",
    `alpha=${alpha}`,
    `borderw=${String(Math.max(1, Math.round(size / 12)))}`,
    "bordercolor=black@0.6",
    `x=${x}`,
    `y=${y}`,
  ];
  return `drawtext=${options.join(":")}`;
}

/** Writes the text where the filter reads it, and returns the per-rendition filter builder. */
export async function prepareWatermark(
  watermark: TranscodeWatermark,
  workspace: string,
): Promise<(variant: StreamVariant) => string> {
  const textFile = path.join(workspace, "watermark.txt");
  await fsp.writeFile(textFile, watermark.text, "utf8");
  const fontFile = watermarkFont();
  return (variant) => watermarkFilter(watermark, variant, textFile, fontFile);
}
