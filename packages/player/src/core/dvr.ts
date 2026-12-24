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

/**
 * How far after the seekable window's start a seek lands at the earliest. hls.js reports the window
 * from the start of the playlist's first segment, and takes any position before that start as "join
 * at the live edge": it loads the newest segments while the playhead waits where nothing is ever
 * buffered. The window's start is that very boundary, and it moves later when hls.js aligns the
 * playlist to the first segment's real timestamps (and as a live window slides), so a seek to it lands
 * just before it about as often as not. Two of the live worker's 2 s segments keep a seek clear of it.
 */
export const WINDOW_START_MARGIN_SECONDS = 4;

/** Where a seek to `time` lands: inside the window, and clear of its start (`WINDOW_START_MARGIN_SECONDS`). */
export function dvrSeekPosition(window: SeekWindow, time: number): number {
  const earliest = Math.min(window.end, window.start + WINDOW_START_MARGIN_SECONDS);
  return Math.min(window.end, Math.max(earliest, time));
}

/** Where HLS resumes `behind` seconds behind live: that far before the window's end, inside it (`dvrSeekPosition`). */
export function hlsResumePosition(window: SeekWindow, behind: number): number {
  return dvrSeekPosition(window, window.end - behind);
}

/** What the player does next while it resumes HLS behind live (`HlsResume`). */
export type HlsResumeAction = { kind: "wait" } | { kind: "seek"; to: number } | { kind: "done" };

/** How close to the target (seconds) the playhead counts as there: one live segment. */
const RESUME_TOLERANCE_SECONDS = 2;
/** Seeks to the target before the resume gives up on the playhead being moved away from it. */
const MAX_RESUME_SEEKS = 3;

const WAIT = { kind: "wait" } as const;
const DONE = { kind: "done" } as const;

/**
 * Moving playback from WebRTC to HLS `behind` seconds behind live. The HLS timeline exists only once
 * hls.js has the playlist, and on the way in the playhead is moved by others too: hls.js seeks to its
 * own start position (the live edge) once the first segment is in, and Video.js's live support seeks
 * to the live edge on the first `play`, in an order that varies from load to load. So the resume is
 * not one seek on the first event: it picks the target once the window is known, seeks there, and
 * seeks back whenever the playhead is moved away before the media is ready there.
 */
export class HlsResume {
  readonly #behind: number;
  #target: number | null = null;
  #seeks = 0;

  constructor(behind: number) {
    this.#behind = behind;
  }

  /** Where playback resumes, once the window is known. */
  get target(): number | null {
    return this.#target;
  }

  /**
   * The next step, for the media at one of its events: its seekable `window` (null until hls.js has
   * the playlist), its playhead, and whether it is `ready` (not seeking, with media to play there).
   */
  next(window: SeekWindow | null, currentTime: number, ready: boolean): HlsResumeAction {
    if (this.#target === null) {
      if (!window) return WAIT;
      this.#target = hlsResumePosition(window, this.#behind);
      this.#seeks = 1;
      return { kind: "seek", to: this.#target };
    }
    if (Math.abs(currentTime - this.#target) <= RESUME_TOLERANCE_SECONDS) return ready ? DONE : WAIT;
    if (this.#seeks >= MAX_RESUME_SEEKS) return DONE;
    this.#seeks += 1;
    return { kind: "seek", to: this.#target };
  }
}
