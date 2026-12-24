const DEFAULT_OFFSET_SECONDS = 3;
const MAX_FRACTION_OF_DURATION = 0.25;

/**
 * Where to grab the poster frame and start the hover preview: 3 seconds in,
 * or a quarter of the way for clips shorter than 12 seconds so short clips
 * still yield both. An unknown duration falls back to the first frame.
 */
export function thumbnailOffsetSeconds(durationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  return Math.min(DEFAULT_OFFSET_SECONDS, durationSeconds * MAX_FRACTION_OF_DURATION);
}
