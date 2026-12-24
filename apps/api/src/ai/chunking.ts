import type { TranscriptSegment } from "./types";

/** A stretch of transcript embedded as one search hit. */
export type TranscriptChunk = TranscriptSegment;

const MIN_WINDOW_SECONDS = 30;
const MAX_WINDOW_SECONDS = 60;

/**
 * Group transcript segments into ~30–60 s windows for embedding: a window
 * closes once it spans 30 s, or before a segment would stretch it past
 * 60 s. Long enough to carry meaning, short enough to jump to the moment.
 */
export function chunkTranscript(segments: TranscriptSegment[]): TranscriptChunk[] {
  const chunks: TranscriptChunk[] = [];
  let current: { start: number; end: number; texts: string[] } | null = null;

  const close = () => {
    if (current) chunks.push({ start: current.start, end: current.end, text: current.texts.join(" ") });
    current = null;
  };

  for (const segment of segments) {
    const text = segment.text.trim();
    if (!text) continue;
    if (current && segment.end - current.start > MAX_WINDOW_SECONDS) close();
    current ??= { start: segment.start, end: segment.end, texts: [] };
    current.end = segment.end;
    current.texts.push(text);
    if (current.end - current.start >= MIN_WINDOW_SECONDS) close();
  }
  close();
  return chunks;
}
