/**
 * Reading Low-Latency HLS media playlists the way the latency suite needs: where the live edge is in
 * wall-clock time (`EXT-X-PROGRAM-DATE-TIME`), which part to block on next, and the server's hold-back.
 */

export interface LowLatencySegment {
  msn: number;
  /** Seconds. */
  duration: number;
  /** Absolute URL of the media segment. */
  uri: string;
  /** Wall-clock start in epoch milliseconds, from the playlist's program date-times. */
  start: number | null;
}

export interface LowLatencyPlaylist {
  segments: LowLatencySegment[];
  /** The init section (`EXT-X-MAP`), absolute. */
  map: string | null;
  /** The segment being written (its parts are listed, it has no `EXTINF` yet) and how many parts it has. */
  nextMsn: number;
  nextPart: number;
  /** Seconds the server tells players to stay behind the edge (`PART-HOLD-BACK`). */
  partHoldBack: number | null;
  /** Wall-clock end of the newest part, in epoch milliseconds: the live edge. */
  edge: number | null;
}

function attribute(line: string, name: string): string | null {
  const match = new RegExp(String.raw`(?:^|[:,])${name}=("[^"]*"|[^,]*)`).exec(line);
  const value = match?.[1];
  if (value === undefined) return null;
  return value.startsWith('"') ? value.slice(1, -1) : value;
}

function numberAfter(line: string, prefix: string): number {
  return Number(line.slice(prefix.length).split(",")[0]);
}

/** Fills every segment's start from the ones that carry a date (gohlslib dates only the newest). */
function dateSegments(segments: LowLatencySegment[]): void {
  const anchor = segments.findIndex((segment) => segment.start !== null);
  if (anchor === -1) return;
  for (let index = anchor + 1; index < segments.length; index++) {
    const previous = segments[index - 1];
    const segment = segments[index];
    const previousStart = previous?.start ?? null;
    if (previous && previousStart !== null && segment && segment.start === null) {
      segment.start = previousStart + previous.duration * 1000;
    }
  }
  for (let index = anchor - 1; index >= 0; index--) {
    const next = segments[index + 1];
    const segment = segments[index];
    const nextStart = next?.start ?? null;
    if (nextStart !== null && segment) segment.start = nextStart - segment.duration * 1000;
  }
}

interface ParseState {
  mediaSequence: number;
  duration: number | null;
  date: number | null;
  parts: number[];
}

export function parseLowLatencyPlaylist(text: string, playlistUrl: string): LowLatencyPlaylist {
  const segments: LowLatencySegment[] = [];
  const state: ParseState = { mediaSequence: 0, duration: null, date: null, parts: [] };
  let map: string | null = null;
  let partHoldBack: number | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("#EXT-X-MEDIA-SEQUENCE:")) state.mediaSequence = numberAfter(line, "#EXT-X-MEDIA-SEQUENCE:");
    else if (line.startsWith("#EXT-X-SERVER-CONTROL:")) {
      const value = attribute(line, "PART-HOLD-BACK");
      partHoldBack = value === null ? null : Number(value);
    } else if (line.startsWith("#EXT-X-MAP:")) {
      const uri = attribute(line, "URI");
      map = uri === null ? null : new URL(uri, playlistUrl).toString();
    } else if (line.startsWith("#EXT-X-PROGRAM-DATE-TIME:")) state.date = Date.parse(line.slice(25));
    else if (line.startsWith("#EXT-X-PART:")) state.parts.push(Number(attribute(line, "DURATION")));
    else if (line.startsWith("#EXTINF:")) state.duration = numberAfter(line, "#EXTINF:");
    else if (line !== "" && !line.startsWith("#") && state.duration !== null) {
      segments.push({
        msn: state.mediaSequence + segments.length,
        duration: state.duration,
        uri: new URL(line, playlistUrl).toString(),
        start: state.date,
      });
      state.duration = null;
      state.date = null;
      state.parts = [];
    }
  }
  dateSegments(segments);
  const last = segments.at(-1);
  const lastStart = last?.start ?? null;
  const openStart = state.date ?? (last && lastStart !== null ? lastStart + last.duration * 1000 : null);
  const openDuration = state.parts.reduce((sum, part) => sum + part, 0);
  return {
    segments,
    map,
    nextMsn: state.mediaSequence + segments.length,
    nextPart: state.parts.length,
    partHoldBack,
    edge: openStart === null ? null : openStart + openDuration * 1000,
  };
}

/** The URIs of a multivariant playlist's media playlists: variants first (highest bandwidth first), then renditions. */
export function mediaPlaylistsOf(master: string, masterUrl: string): { variants: string[]; renditions: string[] } {
  const lines = master.split("\n").map((line) => line.trim());
  const variants: { uri: string; bandwidth: number }[] = [];
  const renditions: string[] = [];
  for (const [index, line] of lines.entries()) {
    if (line.startsWith("#EXT-X-STREAM-INF:")) {
      const uri = lines[index + 1];
      if (uri)
        variants.push({ uri: new URL(uri, masterUrl).toString(), bandwidth: Number(attribute(line, "BANDWIDTH")) });
    } else if (line.startsWith("#EXT-X-MEDIA:")) {
      const uri = attribute(line, "URI");
      if (uri !== null) renditions.push(new URL(uri, masterUrl).toString());
    }
  }
  return {
    variants: variants.toSorted((a, b) => b.bandwidth - a.bandwidth).map((variant) => variant.uri),
    renditions,
  };
}

/** The value below which `fraction` of the samples fall (nearest rank). */
export function percentile(samples: number[], fraction: number): number {
  const sorted = samples.toSorted((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index] ?? Number.NaN;
}
