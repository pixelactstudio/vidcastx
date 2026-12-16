import type { TranscriptSegment } from "@server/ai/types";

export interface TimeRange {
  /** Seconds; open when undefined. */
  from?: number | undefined;
  /** Seconds; open when undefined. */
  to?: number | undefined;
}

/** The segments that overlap `[from, to)`: a segment counts when any part of it is spoken in the range. */
export function segmentsInRange(segments: TranscriptSegment[], range: TimeRange): TranscriptSegment[] {
  const from = range.from ?? 0;
  const to = range.to ?? Number.POSITIVE_INFINITY;
  return segments.filter((segment) => segment.end > from && segment.start < to);
}
