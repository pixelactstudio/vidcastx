/** One segment of a live HLS media playlist, as FFmpeg writes it. */
export interface MediaSegment {
  /** Its media sequence number. */
  sequence: number;
  /** Seconds, from `#EXTINF`. */
  duration: number;
  /** The segment file, relative to the playlist. */
  uri: string;
  /** Wall-clock start (ms since the epoch) from `#EXT-X-PROGRAM-DATE-TIME`, carried forward; null without one. */
  programDateTime: number | null;
  /** A `#EXT-X-DISCONTINUITY` precedes it (FFmpeg restarted). */
  discontinuity: boolean;
}

export interface MediaPlaylist {
  mediaSequence: number;
  segments: MediaSegment[];
}

/** FFmpeg writes `+0000`; `Date.parse` wants `+00:00`. */
function parseProgramDateTime(value: string): number | null {
  const parsed = Date.parse(value.trim().replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(parsed) ? null : parsed;
}

/** Mutable state while walking the lines. */
interface Walk {
  sequence: number;
  duration: number | null;
  dateTime: number | null;
  discontinuity: boolean;
}

function readTag(line: string, walk: Walk, playlist: MediaPlaylist): void {
  if (line.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
    const value = Number.parseInt(line.slice("#EXT-X-MEDIA-SEQUENCE:".length), 10);
    if (Number.isFinite(value)) {
      playlist.mediaSequence = value;
      walk.sequence = value;
    }
  } else if (line.startsWith("#EXTINF:")) {
    const value = Number.parseFloat(line.slice("#EXTINF:".length));
    walk.duration = Number.isFinite(value) ? value : null;
  } else if (line.startsWith("#EXT-X-PROGRAM-DATE-TIME:")) {
    walk.dateTime = parseProgramDateTime(line.slice("#EXT-X-PROGRAM-DATE-TIME:".length));
  } else if (line === "#EXT-X-DISCONTINUITY") {
    walk.discontinuity = true;
  }
}

/**
 * Parse a live media playlist: its media sequence and every complete segment,
 * with the wall-clock time of each (the last `#EXT-X-PROGRAM-DATE-TIME` plus
 * the durations since). Lines it does not know are ignored.
 */
export function parseMediaPlaylist(text: string): MediaPlaylist {
  const playlist: MediaPlaylist = { mediaSequence: 0, segments: [] };
  const walk: Walk = { sequence: 0, duration: null, dateTime: null, discontinuity: false };

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    if (line.startsWith("#")) {
      readTag(line, walk, playlist);
      continue;
    }
    if (walk.duration === null) continue;
    playlist.segments.push({
      sequence: walk.sequence,
      duration: walk.duration,
      uri: line,
      programDateTime: walk.dateTime,
      discontinuity: walk.discontinuity,
    });
    walk.sequence++;
    walk.dateTime = walk.dateTime === null ? null : walk.dateTime + walk.duration * 1000;
    walk.duration = null;
    walk.discontinuity = false;
  }
  return playlist;
}

/**
 * The next chunk to caption: up to `size` segments from `next` on, never
 * across a discontinuity (FFmpeg restarted: timestamps jump). Null until
 * `size` segments are there, unless a discontinuity closes a shorter chunk.
 * Segments that already left the playlist are skipped.
 */
export function nextChunk(playlist: MediaPlaylist, next: number, size: number): MediaSegment[] | null {
  const pending = playlist.segments.filter((segment) => segment.sequence >= next);
  const chunk: MediaSegment[] = [];
  for (const segment of pending) {
    if (chunk.length > 0 && segment.discontinuity) return chunk;
    chunk.push(segment);
    if (chunk.length === size) return chunk;
  }
  return null;
}
