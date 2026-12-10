import type { CSSProperties, Ref } from "react";
import { createElement, useEffect, useImperativeHandle, useRef } from "react";

import type { PlayerChapter, PlayerErrorCode, PlayerLiveState } from "./element/events";
import type { VidcastxPlayerElement } from "./element/vidcastx-player";
import {
  VidcastxChapterChangeEvent,
  VidcastxErrorEvent,
  VidcastxLiveStateEvent,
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

export interface VidcastxPlayerProps {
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
  /** Play without counting a view, for previews by the video's own team. */
  noViewCount?: boolean;
  className?: string;
  /** Theme through CSS variables here, such as `--media-accent-color`. */
  style?: CSSProperties;
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onChapterChange?: (chapter: PlayerChapter | null) => void;
  onError?: (error: { code: PlayerErrorCode; message: string }) => void;
  /** A live stream moved to another state (waiting, live, reconnecting, ended, disabled, recording). */
  onLiveStateChange?: (state: PlayerLiveState) => void;
  ref?: Ref<VidcastxPlayerHandle>;
}

type Handlers = Pick<
  VidcastxPlayerProps,
  "onPlay" | "onPause" | "onEnded" | "onTimeUpdate" | "onChapterChange" | "onError" | "onLiveStateChange"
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
  return () => {
    controller.abort();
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
  noViewCount = false,
  className,
  style,
  ref,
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
    // An empty string, not `true`, so the server render writes the attribute too.
    "no-view-count": noViewCount ? "" : undefined,
  });
}

export type { PlayerChapter, PlayerErrorCode, PlayerLiveState } from "./element/events";
export type { VidcastxPlayerElement } from "./element/vidcastx-player";
