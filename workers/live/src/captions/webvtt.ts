/** One caption, in seconds from the start of its chunk. */
export interface CaptionCue {
  start: number;
  end: number;
  text: string;
}

/** MPEG-TS timestamps are 33-bit counters of a 90 kHz clock. */
const MPEGTS_CLOCK = 90_000;
const MPEGTS_WRAP = 2 ** 33;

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

/** No blank lines (they end a cue), no `-->`, and `<`, `>`, `&` escaped (WebVTT markup). */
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

/** The 90 kHz MPEG-TS timestamp of `seconds` on the media timeline, wrapped like the stream's own. */
export function mpegTsTimestamp(seconds: number): number {
  return Math.round(seconds * MPEGTS_CLOCK) % MPEGTS_WRAP;
}

/**
 * One WebVTT segment of the live subtitles playlist. `X-TIMESTAMP-MAP` ties
 * cue time 0 to the media time the chunk's first video segment starts at
 * (`startPts`, seconds), which is how HLS players line the cues up with the
 * video. Cues are clamped to the chunk; empty ones are dropped.
 */
export function buildVttSegment(cues: readonly CaptionCue[], startPts: number | null, duration: number): string {
  const header =
    startPts === null
      ? ["WEBVTT", ""]
      : ["WEBVTT", `X-TIMESTAMP-MAP=MPEGTS:${String(mpegTsTimestamp(startPts))},LOCAL:00:00:00.000`, ""];
  const body: string[] = [];
  for (const cue of cues) {
    const text = escapeCueText(cue.text);
    const start = Math.max(0, cue.start);
    const end = Math.min(Math.max(start, cue.end), duration);
    if (text === "" || start >= duration) continue;
    body.push(`${formatVttTimestamp(start)} --> ${formatVttTimestamp(end)}`, text, "");
  }
  return [...header, ...body].join("\n");
}

/** One entry of the subtitles media playlist. */
export interface SubtitleSegment {
  sequence: number;
  duration: number;
  uri: string;
  programDateTime: number | null;
  discontinuity: boolean;
}

/**
 * The live subtitles media playlist: a sliding window of WebVTT segments,
 * each with the wall-clock time of the video it covers, so players align it
 * with the video by `EXT-X-PROGRAM-DATE-TIME` as well as by timestamps.
 */
export function buildSubtitlePlaylist(segments: readonly SubtitleSegment[], targetDuration: number): string {
  const first = segments[0];
  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    `#EXT-X-TARGETDURATION:${String(Math.max(1, Math.ceil(targetDuration)))}`,
    `#EXT-X-MEDIA-SEQUENCE:${String(first?.sequence ?? 0)}`,
  ];
  for (const segment of segments) {
    if (segment.discontinuity && segment !== first) lines.push("#EXT-X-DISCONTINUITY");
    if (segment.programDateTime !== null) {
      lines.push(`#EXT-X-PROGRAM-DATE-TIME:${new Date(segment.programDateTime).toISOString()}`);
    }
    lines.push(`#EXTINF:${segment.duration.toFixed(3)},`, segment.uri);
  }
  lines.push("");
  return lines.join("\n");
}
