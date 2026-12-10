import { formatDuration } from "#app/lib/format";

/** A plain-text transcript to download: one `[m:ss] text` line per segment. */
export function transcriptText(title: string, segments: readonly { start: number; text: string }[]): string {
  const lines = segments.map((segment) => `[${formatDuration(segment.start)}] ${segment.text.trim()}`);
  return `${title}\n\n${lines.join("\n")}\n`;
}

/** A safe file name from a video title: `My talk (2026).txt` → `my-talk-2026-transcript.txt`. */
export function transcriptFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "video"}-transcript.txt`;
}
