/** Shapes people know by name, wide and upright. */
const COMMON_RATIOS = [
  [16, 9],
  [4, 3],
  [3, 2],
  [5, 4],
  [1, 1],
  [4, 5],
  [2, 3],
  [3, 4],
  [9, 16],
] as const;

/** Encoders round a side to an even number, so 1366×768 is meant as 16:9. */
const TOLERANCE = 0.01;

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

/** A picture's shape, such as `16:9`; null without a picture (an audio-only file). */
export function aspectRatioOf({ width, height }: { width: number; height: number }): string | null {
  if (width <= 0 || height <= 0) return null;
  const common = COMMON_RATIOS.find(([w, h]) => Math.abs((width * h) / (height * w) - 1) < TOLERANCE);
  if (common) return common.join(":");
  const divisor = greatestCommonDivisor(width, height);
  return `${String(width / divisor)}:${String(height / divisor)}`;
}
