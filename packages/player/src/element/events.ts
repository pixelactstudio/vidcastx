import type { LiveViewKind } from "../core/live";
import type { PlaybackFailure } from "../core/metadata";

/** One chapter as the player's events and `chapters` property describe it. */
export interface PlayerChapter {
  /** Position in the player's chapter list. */
  index: number;
  /** Seconds. */
  startTime: number;
  /** Seconds; null when the video's duration is unknown and this is the last chapter. */
  endTime: number | null;
  title: string;
}

/**
 * Why `<vidcastx-player>` reports an error: one of the playback API's
 * refusals, attributes it cannot use, or the stream failing to play.
 */
export type PlayerErrorCode = PlaybackFailure | "invalid-attributes" | "playback";

/**
 * Where a live stream stands for the viewer: `waiting` to start, `live`, `reconnecting` after a
 * drop, `ended`, `disabled`, or `recording` once the ended stream's recording plays instead.
 */
export type PlayerLiveState = LiveViewKind | "recording";

/** `livestatechange`: a live stream moved to another state (only live streams fire it). */
export class VidcastxLiveStateEvent extends Event {
  readonly state: PlayerLiveState;

  constructor(state: PlayerLiveState) {
    super("livestatechange");
    this.state = state;
  }
}

/** `timeupdate`: the playhead moved. */
export class VidcastxTimeUpdateEvent extends Event {
  /** Seconds. */
  readonly currentTime: number;
  /** Seconds; `NaN` until the stream is known, `Infinity` for a live stream. */
  readonly duration: number;

  constructor(currentTime: number, duration: number) {
    super("timeupdate");
    this.currentTime = currentTime;
    this.duration = duration;
  }
}

/** `chapterchange`: playback entered another chapter (or left every chapter: `chapter` is null). */
export class VidcastxChapterChangeEvent extends Event {
  readonly chapter: PlayerChapter | null;

  constructor(chapter: PlayerChapter | null) {
    super("chapterchange");
    this.chapter = chapter;
  }
}

/** `error`: nothing can be played, with a message fit to show a viewer. */
export class VidcastxErrorEvent extends Event {
  readonly code: PlayerErrorCode;
  readonly message: string;

  constructor(code: PlayerErrorCode, message: string) {
    super("error");
    this.code = code;
    this.message = message;
  }
}
