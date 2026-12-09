import { formatTimestamp } from "./tracks";

/** The times a viewer can seek to in a live stream, in seconds of the media timeline. */
export interface SeekWindow {
  start: number;
  end: number;
}

/**
 * When the viewer counts as live, the Video.js live button's rule, so the bar
 * and the button agree: no more than `LIVE_EDGE_TOLERANCE_SECONDS` behind the
 * player's live edge (`liveEdgeStart`, a few segments before the newest one,
 * where hls.js plays live), or, while that is unknown, within the last
 * `LIVE_TAIL_SECONDS` of the seekable window.
 */
export const LIVE_EDGE_TOLERANCE_SECONDS = 5;
export const LIVE_TAIL_SECONDS = 10;

/** Whether a playhead at `position` is watching live (see `LIVE_EDGE_TOLERANCE_SECONDS`). */
export function isAtLive(position: number, end: number, liveEdgeStart: number): boolean {
  if (Number.isFinite(liveEdgeStart)) return position >= liveEdgeStart - LIVE_EDGE_TOLERANCE_SECONDS;
  return end - position <= LIVE_TAIL_SECONDS;
}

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
  /** Whether the viewer is watching live (`isAtLive`). */
  atLive: boolean;
}

/**
 * The DVR bar for a stream with a DVR window of `dvrWindowSeconds`, or null
 * when there is nothing to show: no DVR, no seekable video yet, or no known
 * playhead. `liveEdgeStart` is the player's live edge (`NaN` when unknown).
 */
export function dvrBar(
  dvrWindowSeconds: number,
  window: SeekWindow | null,
  currentTime: number,
  liveEdgeStart = Number.NaN,
): DvrBar | null {
  if (dvrWindowSeconds <= 0 || !window || !Number.isFinite(currentTime)) return null;
  const position = Math.min(Math.max(currentTime, window.start), window.end);
  const behind = window.end - position;
  return {
    start: window.start,
    end: window.end,
    position,
    behind,
    atLive: isAtLive(position, window.end, liveEdgeStart),
  };
}

/** How far behind live, as the bar labels it: `LIVE`, or `-1:05` / `-1:02:03`. */
export function formatBehindLive(bar: Pick<DvrBar, "behind" | "atLive">): string {
  return bar.atLive ? "LIVE" : `-${formatTimestamp(bar.behind)}`;
}

/**
 * The DVR bar while the stream plays over WebRTC, which has no past to seek in:
 * the stream's whole DVR window, with the viewer at its live end. Picking a
 * time on it moves playback to HLS (see `webrtcSeekBehind`). Null without DVR.
 */
export function webrtcDvrBar(dvrWindowSeconds: number): DvrBar | null {
  return dvrBar(dvrWindowSeconds, { start: 0, end: dvrWindowSeconds }, dvrWindowSeconds);
}

/**
 * How far behind live a time picked on the WebRTC bar (`webrtcDvrBar`) is, or
 * 0 when it is still live (within `LIVE_TAIL_SECONDS`): the viewer stays on WebRTC.
 */
export function webrtcSeekBehind(dvrWindowSeconds: number, time: number): number {
  const behind = Math.max(0, dvrWindowSeconds - time);
  return behind <= LIVE_TAIL_SECONDS ? 0 : behind;
}

/** Where HLS resumes `behind` seconds behind live: that far before the window's end, held inside it. */
export function hlsResumePosition(window: SeekWindow, behind: number): number {
  return Math.min(window.end, Math.max(window.start, window.end - behind));
}
