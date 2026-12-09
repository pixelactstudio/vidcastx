import { formatTimestamp } from "./tracks";

/** The times a viewer can seek to in a live stream, in seconds of the media timeline. */
export interface SeekWindow {
  start: number;
  end: number;
}

/**
 * How far behind the newest video still counts as live, in seconds: the same
 * tolerance as the Video.js live button, so the bar and the button agree.
 */
export const LIVE_EDGE_SECONDS = 5;

/**
 * The span of the seekable ranges (`[start, end]` pairs, as the player store
 * reports them): from the oldest start to the newest end. Null when there is
 * no finite, non-empty range yet.
 */
export function seekWindow(ranges: readonly (readonly [number, number])[]): SeekWindow | null {
  let start = Number.POSITIVE_INFINITY;
  let end = Number.NEGATIVE_INFINITY;
  for (const [rangeStart, rangeEnd] of ranges) {
    if (!Number.isFinite(rangeStart) || !Number.isFinite(rangeEnd) || rangeEnd <= rangeStart) continue;
    start = Math.min(start, rangeStart);
    end = Math.max(end, rangeEnd);
  }
  return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null;
}

/** What the DVR bar shows: the window, where the viewer is in it and how far behind live. */
export interface DvrBar {
  start: number;
  end: number;
  /** The playhead, held inside the window. */
  position: number;
  /** Seconds behind the newest video. */
  behind: number;
  /** Whether the viewer is watching live (within `LIVE_EDGE_SECONDS` of the end). */
  atLive: boolean;
}

/**
 * The DVR bar for a stream with a DVR window of `dvrWindowSeconds`, or null
 * when there is nothing to show: no DVR, no seekable video yet, or no known
 * playhead.
 */
export function dvrBar(dvrWindowSeconds: number, window: SeekWindow | null, currentTime: number): DvrBar | null {
  if (dvrWindowSeconds <= 0 || !window || !Number.isFinite(currentTime)) return null;
  const position = Math.min(Math.max(currentTime, window.start), window.end);
  const behind = window.end - position;
  return { start: window.start, end: window.end, position, behind, atLive: behind <= LIVE_EDGE_SECONDS };
}

/** How far behind live, as the bar labels it: `LIVE`, or `-1:05` / `-1:02:03`. */
export function formatBehindLive(bar: Pick<DvrBar, "behind" | "atLive">): string {
  return bar.atLive ? "LIVE" : `-${formatTimestamp(bar.behind)}`;
}
