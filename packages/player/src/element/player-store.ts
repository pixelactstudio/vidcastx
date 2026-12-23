import type { AudioTrackState, RenditionState, SettingsState, TextTrackState } from "../core/settings";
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTextTrack(value: unknown): value is TextTrackState {
  return isRecord(value) && ["id", "kind", "label", "language", "mode"].every((key) => typeof value[key] === "string");
}

function isAudioTrack(value: unknown): value is AudioTrackState {
  if (!isRecord(value) || typeof value.enabled !== "boolean") return false;
  return ["id", "label", "language"].every((key) => typeof value[key] === "string");
}

function isRendition(value: unknown): value is RenditionState {
  return isRecord(value) && typeof value.id === "string" && typeof value.selected === "boolean";
}

function listOf<T>(store: PlayerStore, key: string, guard: (value: unknown) => value is T): T[] {
  const list: unknown = Reflect.get(store, key);
  return Array.isArray(list) ? list.filter((entry: unknown) => guard(entry)) : [];
}

/** What the settings menu is built from: the store's tracks, renditions and speed. */
export function settingsState(store: PlayerStore): SettingsState {
  const active: unknown = Reflect.get(store, "activeVideoRendition");
  const rate: unknown = Reflect.get(store, "playbackRate");
  const canChangeRate = Reflect.get(store, "playbackRateAvailability") === "available";
  return {
    textTracks: listOf(store, "textTrackList", isTextTrack),
    audioTracks: listOf(store, "audioTrackList", isAudioTrack),
    renditions: listOf(store, "videoRenditionList", isRendition),
    activeRendition: isRendition(active) ? active : null,
    playbackRate: canChangeRate && typeof rate === "number" ? rate : null,
  };
}

export function isPictureInPicture(store: PlayerStore): boolean {
  return Reflect.get(store, "isPictureInPicture") === true;
}

type StoreAction =
  | "selectSubtitlesTrack"
  | "selectAudioTrack"
  | "selectVideoRendition"
  | "setPlaybackRate"
  | "exitPictureInPicture";

/** Calls one of the store's actions, when the player has the feature that provides it. */
export function storeAction(store: PlayerStore, name: StoreAction, ...args: (string | number | null)[]): void {
  const action: unknown = Reflect.get(store, name);
  if (typeof action !== "function") return;
  const result: unknown = Reflect.apply(action, store, args);
  if (result instanceof Promise) {
    result.catch((error: unknown) => {
      console.warn(`vidcastx-player: ${name} failed`, error);
    });
  }
}
