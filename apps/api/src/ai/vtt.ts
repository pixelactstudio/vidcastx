import type { TranscriptSegment } from "./types";

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

/** `HH:MM:SS.mmm`, the WebVTT cue timestamp format. */
export function formatVttTimestamp(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}.${pad(totalMs % 1000, 3)}`;
}

/**
 * Cue text may not contain a blank line (it would end the cue) or `-->`
 * (it would read as a timing line); `<` and `&` are markup in WebVTT.
 */
function escapeCueText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** Build a WebVTT captions file, one cue per non-empty segment. */
export function buildWebVtt(segments: TranscriptSegment[]): string {
  const cues: string[] = [];
  for (const segment of segments) {
    const text = escapeCueText(segment.text);
    if (!text) continue;
    const end = Math.max(segment.start, segment.end);
    cues.push(
      `${String(cues.length + 1)}\n${formatVttTimestamp(segment.start)} --> ${formatVttTimestamp(end)}\n${text}\n`,
    );
  }
  return ["WEBVTT\n", ...cues].join("\n");
}
