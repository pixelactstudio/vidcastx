import type { ChapterCue } from "../core/tracks";

/** A text track the player added; removing it takes its cues off the timeline. */
export interface TextTrackHandle {
  remove: () => void;
}

/** The two side-loaded tracks: chapters as cues, the storyboard as a WebVTT file. */
export type PlayerTextTrack =
  | { kind: "chapters"; cues: readonly ChapterCue[] }
  | { kind: "metadata"; label: "thumbnails"; src: string };

/**
 * The part of the Video.js player store this package uses.
 *
 * The store's own type is a deep generic inferred from the player's features
 * in `@videojs/core`; the type-aware linter cannot follow it, so the element
 * reads the store through this interface, checked at runtime.
 */
export interface PlayerStore {
  readonly controlsVisible: boolean;
  /** Calls `listener` on every state change; returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void;
  /** Keeps the controls shown until the returned release function is called. */
  requestControlsLock: () => () => void;
  addTextTrack: (track: PlayerTextTrack) => TextTrackHandle;
  /** Clears the error the store holds, which closes the skin's error dialog. */
  dismissError: () => void;
}

const STORE_METHODS = ["subscribe", "requestControlsLock", "addTextTrack", "dismissError"] as const;

function isPlayerStore(value: unknown): value is PlayerStore {
  if (typeof value !== "object" || value === null) return false;
  return STORE_METHODS.every((name) => {
    const member: unknown = Reflect.get(value, name);
    return typeof member === "function";
  });
}

/** The store of a `<video-player>` element, or null when it has none (it was not upgraded). */
export function playerStore(player: Element): PlayerStore | null {
  const store: unknown = Reflect.get(player, "store");
  return isPlayerStore(store) ? store : null;
}

function isTimeRange(value: unknown): value is readonly [number, number] {
  if (!Array.isArray(value)) return false;
  const times: unknown[] = value;
  return times.length === 2 && times.every((time) => typeof time === "number");
}

/**
 * The store's seekable ranges (the buffer feature's `seekable`, `[start, end]`
 * pairs), read at runtime like the rest of the store; empty when it has none.
 */
export function seekableRanges(store: PlayerStore): (readonly [number, number])[] {
  const seekable: unknown = Reflect.get(store, "seekable");
  if (!Array.isArray(seekable)) return [];
  const ranges: unknown[] = seekable;
  return ranges.filter((range) => isTimeRange(range));
}

/** The live feature's `liveEdgeStart` (seconds), or `NaN` when the store has none. */
export function liveEdgeStart(store: PlayerStore): number {
  const value: unknown = Reflect.get(store, "liveEdgeStart");
  return typeof value === "number" ? value : Number.NaN;
}
