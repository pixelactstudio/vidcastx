import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import type { RefObject } from "react";
import { useEffect } from "react";

import type { EmbedCommand, EmbedEvent, EmbedMessage } from "#app/features/watch/utils/embed-bridge";
import { embedMessage, framingOrigin, parseEmbedCommand, TimeThrottle } from "#app/features/watch/utils/embed-bridge";

/** How often `timeupdate` reaches the framing page (ms). */
const TIME_UPDATE_INTERVAL_MS = 250;
/** Media events posted with the player's state and nothing else. */
const STATE_EVENTS = [
  "play",
  "pause",
  "ended",
  "seeking",
  "seeked",
  "volumechange",
  "ratechange",
  "waiting",
  "playing",
] as const;

/** Player events posted with their details, under the protocol's name for them. */
const DETAIL_EVENTS = [
  ["milestone", "progress"],
  ["qualitychange", "qualitychange"],
  ["chapterchange", "chapterchange"],
  ["calltoaction", "calltoaction"],
  ["error", "error"],
] as const;

/** `location.ancestorOrigins`, which Firefox does not have (the DOM types say every browser does). */
function ancestorOrigins(): string[] | undefined {
  const list: unknown = Reflect.get(globalThis.location, "ancestorOrigins");
  return list instanceof DOMStringList ? [...list] : undefined;
}

type PlayerElement = NonNullable<VidcastxPlayerHandle["element"]>;

function playerState(player: PlayerElement): EmbedMessage["data"] {
  return {
    currentTime: player.currentTime,
    duration: Number.isFinite(player.duration) ? player.duration : null,
    paused: player.paused,
    muted: player.muted,
    volume: player.volume,
    playbackRate: player.playbackRate,
  };
}

function eventData(event: Event): EmbedMessage["data"] {
  const data: EmbedMessage["data"] = {};
  for (const key of ["percent", "width", "height", "code", "message", "id", "placement", "url"] as const) {
    const value: unknown = Reflect.get(event, key);
    if (typeof value === "number" || typeof value === "string") data[key] = value;
  }
  if (event.type === "chapterchange") {
    const chapter: unknown = Reflect.get(event, "chapter");
    const title: unknown = chapter && typeof chapter === "object" ? Reflect.get(chapter, "title") : null;
    data.chapter = typeof title === "string" ? title : null;
  }
  return data;
}

function runCommand(player: PlayerElement, command: EmbedCommand, post: (event: EmbedEvent) => void): void {
  switch (command.command) {
    case "play": {
      player.play().catch((error: unknown) => {
        // The browser's autoplay policy: the framing page can start it muted instead.
        console.warn("embed: the player refused to start", error);
      });
      break;
    }
    case "pause": {
      player.pause();
      break;
    }
    case "seek": {
      player.seekTo(command.value, { play: !player.paused });
      break;
    }
    case "setVolume": {
      player.volume = command.value;
      break;
    }
    case "mute": {
      player.muted = true;
      break;
    }
    case "unmute": {
      player.muted = false;
      break;
    }
    case "setPlaybackRate": {
      player.playbackRate = command.value;
      break;
    }
    case "getState": {
      post("state");
      break;
    }
  }
}

/**
 * The embed's postMessage API: posts the player's events to the page that frames it
 * (`{ source: "vidcastx", version: 1, event, data }`) and takes commands from that page only.
 * Does nothing when the embed is not framed.
 */
export function useEmbedBridge(handle: RefObject<VidcastxPlayerHandle | null>, enabled: boolean): void {
  useEffect(() => {
    if (!enabled || globalThis.parent === globalThis.window) return;
    const parent = globalThis.parent;
    const controller = new AbortController();
    const { signal } = controller;
    const throttle = new TimeThrottle(TIME_UPDATE_INTERVAL_MS);
    let attached: PlayerElement | null = null;

    // Messages go to the framing page's origin only, never to whatever the frame navigates to.
    let target = framingOrigin(ancestorOrigins(), document.referrer);
    const post = (event: EmbedEvent, data: EmbedMessage["data"] = {}) => {
      if (!target) return;
      const state = attached ? playerState(attached) : {};
      parent.postMessage(embedMessage(event, { ...state, ...data }), target);
    };

    const attach = (player: PlayerElement) => {
      attached = player;
      for (const type of STATE_EVENTS) {
        player.addEventListener(
          type,
          () => {
            post(type);
          },
          { signal },
        );
      }
      player.addEventListener(
        "timeupdate",
        () => {
          if (throttle.take(performance.now())) post("timeupdate");
        },
        { signal },
      );
      for (const [type, name] of DETAIL_EVENTS) {
        player.addEventListener(
          type,
          (event) => {
            post(name, eventData(event));
          },
          { signal },
        );
      }
      post("ready");
    };

    // The player element registers after hydration; wait for it.
    const timer = setInterval(() => {
      const player = handle.current?.element;
      if (!player) return;
      clearInterval(timer);
      attach(player);
    }, 50);
    signal.addEventListener(
      "abort",
      () => {
        clearInterval(timer);
      },
      { once: true },
    );

    globalThis.addEventListener(
      "message",
      (event: MessageEvent) => {
        if (event.source !== parent) return;
        const command = parseEmbedCommand(event.data);
        if (!command) return;
        // A page that sends no referrer: its first command tells the embed where to answer, even
        // before the player is there (it says `ready` once it is).
        if (!target && event.origin !== "null") {
          target = event.origin;
          if (attached) post("ready");
        }
        if (!attached) return;
        runCommand(attached, command, post);
      },
      { signal },
    );
    return () => {
      controller.abort();
    };
  }, [handle, enabled]);
}
