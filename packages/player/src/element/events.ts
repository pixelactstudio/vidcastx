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

/** `milestone`: playback passed 25, 50, 75 or 100 percent of the video, once each per load. */
export class VidcastxProgressEvent extends Event {
  /** 25, 50, 75 or 100. */
  readonly percent: number;
  /** Seconds. */
  readonly currentTime: number;

  constructor(percent: number, currentTime: number) {
    super("milestone");
    this.percent = percent;
    this.currentTime = currentTime;
  }
}

/** `qualitychange`: the picture switched to another rendition (its size in pixels). */
export class VidcastxQualityChangeEvent extends Event {
  readonly width: number;
  readonly height: number;

  constructor(width: number, height: number) {
    super("qualitychange");
    this.width = width;
    this.height = height;
  }
}

/**
 * `next`: the viewer picked "Up next" on the end screen. Cancelable: call `preventDefault()` to
 * handle it yourself (navigate to another page); otherwise the player loads that playback ID and plays.
 */
export class VidcastxNextEvent extends Event {
  readonly playbackId: string;

  constructor(playbackId: string) {
    super("next", { cancelable: true });
    this.playbackId = playbackId;
  }
}

/**
 * `calltoaction`: the viewer clicked a call to action's button (the link opens in a new tab
 * whatever listeners do), with the call to action's ID, placement and URL.
 */
export class VidcastxCallToActionEvent extends Event {
  readonly id: string;
  readonly placement: "overlay" | "end";
  readonly url: string;

  constructor(id: string, placement: "overlay" | "end", url: string) {
    super("calltoaction");
    this.id = id;
    this.placement = placement;
    this.url = url;
  }
}

/** `menuaction`: the viewer picked one of the host's rows of the settings menu (`menu-action`, `menu-links`). */
export class VidcastxMenuActionEvent extends Event {
  /** The row's label. */
  readonly label: string;

  constructor(label: string) {
    super("menuaction");
    this.label = label;
  }
}

/** `resumechoice`: the viewer answered the resume prompt (`resume-time`). */
export class VidcastxResumeChoiceEvent extends Event {
  /** True for "Resume" (the player then plays from `time`), false for starting over. */
  readonly resume: boolean;
  /** Seconds: where the prompt offered to continue. */
  readonly time: number;

  constructor(resume: boolean, time: number) {
    super("resumechoice");
    this.resume = resume;
    this.time = time;
  }
}
