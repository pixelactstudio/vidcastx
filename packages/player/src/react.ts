import type { CSSProperties, Ref } from "react";
import { createElement, useEffect, useImperativeHandle, useRef } from "react";

import type { PlayerChapter, PlayerErrorCode, PlayerLiveState } from "./element/events";
import type { VidcastxPlayerElement } from "./element/vidcastx-player";
import {
  VidcastxCallToActionEvent,
  VidcastxChapterChangeEvent,
  VidcastxErrorEvent,
  VidcastxLiveStateEvent,
  VidcastxMenuActionEvent,
  VidcastxNextEvent,
  VidcastxProgressEvent,
  VidcastxQualityChangeEvent,
  VidcastxResumeChoiceEvent,
  VidcastxTimeUpdateEvent,
} from "./element/events";

const TAG = "vidcastx-player";

/** What a `ref` on `<VidcastxPlayer>` can do. Calls before the player has loaded do nothing. */
export interface VidcastxPlayerHandle {
  /** The `<vidcastx-player>` element, once it is registered. */
  readonly element: VidcastxPlayerElement | null;
  /** Jumps to `seconds` and, unless `play` is false, starts playing. */
  seekTo: (seconds: number, options?: { play?: boolean }) => void;
  play: () => Promise<void>;
  pause: () => void;
}

/** Presentation and tracking options; each maps to the element attribute of the same name. */
export interface VidcastxPlayerOptions {
  /** Where to stop: seconds, or `1:30`, `1m30s`. */
  endTime?: number | string | null;
  /** A caption language to turn on (`en`, `pt-br`), or `off`. */
  defaultCaptions?: string | null;
  /** Accent colour of the controls, as hex. */
  accentColor?: string | null;
  /** Hides the controls (background loops). */
  noControls?: boolean;
  preload?: "none" | "metadata" | "auto" | null;
  /** The tallest rendition automatic quality picks, such as 720. */
  maxResolution?: number | null;
  /** The speed to start at, 0.25 to 4. */
  playbackRate?: number | null;
  /** Counts no view. */
  disableTracking?: boolean;
  /** Counts the view without storing a viewer ID in the browser. */
  disableViewerId?: boolean;
  /** Shows Replay when the video ends. */
  endScreen?: boolean;
  /** The video "Up next" on the end screen offers. */
  nextPlaybackId?: string | null;
  nextTitle?: string | null;
  /** The playback token of the next video, when it is signed. */
  nextToken?: string | null;
  /** Hides the title over the video (a page that shows it itself). */
  noTitle?: boolean;
  /** The label of one more row at the end of the settings menu, such as "Report this video". */
  menuAction?: string | null;
  /** Labels of rows above it that act at once, such as "Copy link". */
  menuLinks?: readonly string[];
  /** Where the viewer stopped last time (seconds): the player offers to continue there. */
  resumeTime?: number | null;
}

export interface VidcastxPlayerProps extends VidcastxPlayerOptions {
  /** The video's playback ID (`pb_…`). */
  playbackId: string;
  /** Your Vidcastx API, such as `https://api.example.com`. */
  apiUrl: string;
  /** The playback token of a signed (private) video. */
  token?: string | null;
  /** Where to start: seconds, or `1:30`, `1m30s`. */
  startTime?: number | string | null;
  autoplay?: boolean;
  muted?: boolean;
  loop?: boolean;
  /** Replaces the video's own poster. */
  poster?: string | null;
  className?: string;
  /** Theme through CSS variables here, such as `--vidcastx-button-color`. */
  style?: CSSProperties;
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onChapterChange?: (chapter: PlayerChapter | null) => void;
  onError?: (error: { code: PlayerErrorCode; message: string }) => void;
  /** A live stream moved to another state (waiting, live, reconnecting, ended, disabled, recording). */
  onLiveStateChange?: (state: PlayerLiveState) => void;
  /** Playback passed 25, 50, 75 or 100 percent of the video. */
  onMilestone?: (percent: number, currentTime: number) => void;
  /** The picture switched to another rendition. */
  onQualityChange?: (size: { width: number; height: number }) => void;
  /**
   * The viewer picked "Up next". Call `preventDefault()` to handle it yourself (navigate); otherwise the
   * player loads and plays that video.
   */
  onNext?: (next: { playbackId: string; preventDefault: () => void }) => void;
  /** The viewer clicked a call to action's button (its link opens in a new tab). */
  onCallToAction?: (cta: { id: string; placement: "overlay" | "end"; url: string }) => void;
  /** The viewer picked the `menuAction` row or one of the `menuLinks`; `label` says which. */
  onMenuAction?: (label: string) => void;
  /** The viewer answered the resume prompt; on "Resume" the player already plays from `time`. */
  onResumeChoice?: (choice: { resume: boolean; time: number }) => void;
  ref?: Ref<VidcastxPlayerHandle>;
}

type Handlers = Pick<
  VidcastxPlayerProps,
  | "onPlay"
  | "onPause"
  | "onEnded"
  | "onTimeUpdate"
  | "onChapterChange"
  | "onError"
  | "onLiveStateChange"
  | "onMilestone"
  | "onQualityChange"
  | "onNext"
  | "onCallToAction"
  | "onMenuAction"
  | "onResumeChoice"
>;

/** The element once its class is registered (before that it is a plain, method-less element). */
function upgraded(element: VidcastxPlayerElement | null): VidcastxPlayerElement | null {
  return element && customElements.get(TAG) ? element : null;
}

/** Routes the element's events to the latest handlers, so changing a handler never re-subscribes. */
function listen(element: VidcastxPlayerElement, handlers: { current: Handlers }): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  element.addEventListener(
    "play",
    () => {
      handlers.current.onPlay?.();
    },
    { signal },
  );
  element.addEventListener(
    "pause",
    () => {
      handlers.current.onPause?.();
    },
    { signal },
  );
  element.addEventListener(
    "ended",
    () => {
      handlers.current.onEnded?.();
    },
    { signal },
  );
  element.addEventListener(
    "timeupdate",
    (event) => {
      if (event instanceof VidcastxTimeUpdateEvent) handlers.current.onTimeUpdate?.(event.currentTime, event.duration);
    },
    { signal },
  );
  element.addEventListener(
    "chapterchange",
    (event) => {
      if (event instanceof VidcastxChapterChangeEvent) handlers.current.onChapterChange?.(event.chapter);
    },
    { signal },
  );
  element.addEventListener(
    "error",
    (event) => {
      if (event instanceof VidcastxErrorEvent) handlers.current.onError?.({ code: event.code, message: event.message });
    },
    { signal },
  );
  element.addEventListener(
    "livestatechange",
    (event) => {
      if (event instanceof VidcastxLiveStateEvent) handlers.current.onLiveStateChange?.(event.state);
    },
    { signal },
  );
  element.addEventListener(
    "milestone",
    (event) => {
      if (event instanceof VidcastxProgressEvent) handlers.current.onMilestone?.(event.percent, event.currentTime);
    },
    { signal },
  );
  element.addEventListener(
    "qualitychange",
    (event) => {
      if (event instanceof VidcastxQualityChangeEvent)
        handlers.current.onQualityChange?.({ width: event.width, height: event.height });
    },
    { signal },
  );
  element.addEventListener(
    "next",
    (event) => {
      if (event instanceof VidcastxNextEvent) {
        handlers.current.onNext?.({
          playbackId: event.playbackId,
          preventDefault: () => {
            event.preventDefault();
          },
        });
      }
    },
    { signal },
  );
  element.addEventListener(
    "calltoaction",
    (event) => {
      if (event instanceof VidcastxCallToActionEvent) {
        handlers.current.onCallToAction?.({ id: event.id, placement: event.placement, url: event.url });
      }
    },
    { signal },
  );
  element.addEventListener(
    "menuaction",
    (event) => {
      if (event instanceof VidcastxMenuActionEvent) handlers.current.onMenuAction?.(event.label);
    },
    { signal },
  );
  element.addEventListener(
    "resumechoice",
    (event) => {
      if (event instanceof VidcastxResumeChoiceEvent) {
        handlers.current.onResumeChoice?.({ resume: event.resume, time: event.time });
      }
    },
    { signal },
  );
  return () => {
    controller.abort();
  };
}

function text(value: number | string | null | undefined): string | undefined {
  return value === null || value === undefined ? undefined : String(value);
}

/** The element attributes for `options` (absent ones left out). */
function optionAttributes(options: VidcastxPlayerOptions): Record<string, string | boolean | undefined> {
  return {
    "end-time": text(options.endTime),
    "default-captions": text(options.defaultCaptions),
    "accent-color": text(options.accentColor),
    "no-controls": options.noControls === true ? true : undefined,
    preload: text(options.preload),
    "max-resolution": text(options.maxResolution),
    "playback-rate": text(options.playbackRate),
    "disable-tracking": options.disableTracking === true ? true : undefined,
    "disable-viewer-id": options.disableViewerId === true ? true : undefined,
    "end-screen": options.endScreen === true ? true : undefined,
    "next-playback-id": text(options.nextPlaybackId),
    "next-title": text(options.nextTitle),
    "next-token": text(options.nextToken),
    "no-title": options.noTitle === true ? true : undefined,
    "menu-action": text(options.menuAction),
    "menu-links": options.menuLinks?.join("\n"),
    "resume-time": text(options.resumeTime),
  };
}

/**
 * The Vidcastx player for React: renders `<vidcastx-player>` and registers
 * it on the client (the player code loads after hydration, so the component
 * is safe to server-render).
 */
export function VidcastxPlayer({
  playbackId,
  apiUrl,
  token,
  startTime,
  autoplay = false,
  muted = false,
  loop = false,
  poster,
  className,
  style,
  ref,
  endTime,
  defaultCaptions,
  accentColor,
  noControls,
  preload,
  maxResolution,
  playbackRate,
  disableTracking,
  disableViewerId,
  endScreen,
  nextPlaybackId,
  nextTitle,
  nextToken,
  noTitle,
  menuAction,
  menuLinks,
  resumeTime,
  ...handlers
}: VidcastxPlayerProps) {
  const elementRef = useRef<VidcastxPlayerElement>(null);
  const handlersRef = useRef<Handlers>(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    import("./index").catch((error: unknown) => {
      console.error("could not load the Vidcastx player", error);
    });
    const element = elementRef.current;
    return element ? listen(element, handlersRef) : undefined;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      get element() {
        return upgraded(elementRef.current);
      },
      seekTo(seconds, options) {
        upgraded(elementRef.current)?.seekTo(seconds, options);
      },
      async play() {
        await upgraded(elementRef.current)?.play();
      },
      pause() {
        upgraded(elementRef.current)?.pause();
      },
    }),
    [],
  );

  return createElement(TAG, {
    ref: elementRef,
    className,
    style,
    "playback-id": playbackId,
    "api-url": apiUrl,
    token: token ?? undefined,
    "start-time": startTime === null || startTime === undefined ? undefined : String(startTime),
    poster: poster ?? undefined,
    autoplay,
    muted,
    loop,
    ...optionAttributes({
      endTime,
      defaultCaptions,
      accentColor,
      noControls,
      preload,
      maxResolution,
      playbackRate,
      disableTracking,
      disableViewerId,
      endScreen,
      nextPlaybackId,
      nextTitle,
      nextToken,
      noTitle,
      menuAction,
      menuLinks,
      resumeTime,
    }),
  });
}

export type { PlayerChapter, PlayerErrorCode, PlayerLiveState } from "./element/events";
export type { VidcastxPlayerElement } from "./element/vidcastx-player";
