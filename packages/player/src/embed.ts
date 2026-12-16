/**
 * `@vidcastx/player/embed`: drive a Vidcastx embed (`<iframe src="…/embed/pb_…">`) from the page that
 * frames it, over the embed's postMessage protocol (version 1). It loads nothing from Vidcastx and
 * has no dependencies; the protocol itself is documented for pages that would rather not use it.
 *
 * ```ts
 * const embed = new VidcastxEmbed(document.querySelector("iframe")!);
 * embed.on("ended", () => unlockNextLesson());
 * embed.on("progress", ({ percent }) => saveProgress(percent));
 * embed.play();
 * ```
 */

/** The protocol version this helper speaks. */
export const EMBED_PROTOCOL_VERSION = 1;
const SOURCE = "vidcastx";

/** Events the embed posts. `progress` is a 25, 50, 75 or 100 percent milestone. */
export type EmbedEventName =
  | "ready"
  | "play"
  | "pause"
  | "ended"
  | "timeupdate"
  | "seeking"
  | "seeked"
  | "volumechange"
  | "ratechange"
  | "waiting"
  | "playing"
  | "qualitychange"
  | "progress"
  | "chapterchange"
  | "calltoaction"
  | "error"
  | "state";

/** What every event carries: the player's state (`currentTime`, `duration`, `paused`, …) and the event's details. */
export type EmbedEventData = Record<string, string | number | boolean | null>;

type Listener = (data: EmbedEventData) => void;

/** A command, as the embed takes it. */
type Command =
  | { command: "play" | "pause" | "mute" | "unmute" | "getState" }
  | { command: "seek" | "setVolume" | "setPlaybackRate"; value: number };

/** The parts of an `<iframe>` the helper uses. */
export interface EmbedFrame {
  readonly src: string;
  readonly contentWindow: { postMessage: (message: unknown, targetOrigin: string) => void } | null;
  addEventListener: (type: "load", listener: () => void) => void;
  removeEventListener: (type: "load", listener: () => void) => void;
}

/** Where messages from the embed arrive: the framing page's window. */
type MessageHost = Pick<EventTarget, "addEventListener" | "removeEventListener">;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function eventData(value: unknown): EmbedEventData {
  if (!isObject(value)) return {};
  const data: EmbedEventData = {};
  for (const [key, field] of Object.entries(value)) {
    if (typeof field === "string" || typeof field === "number" || typeof field === "boolean" || field === null) {
      data[key] = field;
    }
  }
  return data;
}

/** Controls one embed and hears its events. Commands sent before the embed is ready wait for it. */
export class VidcastxEmbed {
  readonly #frame: EmbedFrame;
  readonly #origin: string;
  readonly #host: MessageHost;
  readonly #listeners = new Map<EmbedEventName, Set<Listener>>();
  readonly #pending: Command[] = [];
  readonly #stateWaiters: ((state: EmbedEventData) => void)[] = [];
  #ready = false;

  readonly #onMessage = (event: Event) => {
    if (!(event instanceof MessageEvent) || event.origin !== this.#origin) return;
    if (event.source !== null && event.source !== this.#frame.contentWindow) return;
    const message: unknown = event.data;
    if (!isObject(message) || message.source !== SOURCE || message.version !== EMBED_PROTOCOL_VERSION) return;
    if (typeof message.event !== "string") return;
    this.#receive(message.event, eventData(message.data));
  };

  readonly #onLoad = () => {
    // A new page in the frame: wait for it to be ready again, and ask it to say so.
    this.#ready = false;
    this.#post({ command: "getState" });
  };

  /**
   * `origin` is the embed's origin; by default the origin of the frame's `src`. Pass `host` only in
   * tests (default: the page's window).
   */
  constructor(frame: EmbedFrame, options: { origin?: string; host?: MessageHost } = {}) {
    this.#frame = frame;
    this.#origin = options.origin ?? new URL(frame.src).origin;
    this.#host = options.host ?? globalThis;
    this.#host.addEventListener("message", this.#onMessage);
    frame.addEventListener("load", this.#onLoad);
    // The embed may already be ready: its answer to this tells us.
    this.#post({ command: "getState" });
  }

  /** Listen to an event; returns a function that stops listening. */
  on(event: EmbedEventName, listener: Listener): () => void {
    const listeners = this.#listeners.get(event) ?? new Set<Listener>();
    listeners.add(listener);
    this.#listeners.set(event, listeners);
    return () => {
      listeners.delete(listener);
    };
  }

  play(): void {
    this.#send({ command: "play" });
  }

  pause(): void {
    this.#send({ command: "pause" });
  }

  /** Jumps to `seconds`; keeps playing if it was. */
  seek(seconds: number): void {
    this.#send({ command: "seek", value: Math.max(0, seconds) });
  }

  /** 0 to 1. */
  setVolume(volume: number): void {
    this.#send({ command: "setVolume", value: Math.min(1, Math.max(0, volume)) });
  }

  mute(): void {
    this.#send({ command: "mute" });
  }

  unmute(): void {
    this.#send({ command: "unmute" });
  }

  /** 0.25 to 4. */
  setPlaybackRate(rate: number): void {
    this.#send({ command: "setPlaybackRate", value: Math.min(4, Math.max(0.25, rate)) });
  }

  /** The player's state: `currentTime`, `duration`, `paused`, `muted`, `volume`, `playbackRate`. */
  getState(): Promise<EmbedEventData> {
    return new Promise((resolve) => {
      this.#stateWaiters.push(resolve);
      this.#send({ command: "getState" });
    });
  }

  /** Stop listening to the embed. */
  destroy(): void {
    this.#host.removeEventListener("message", this.#onMessage);
    this.#frame.removeEventListener("load", this.#onLoad);
    this.#listeners.clear();
  }

  #receive(event: string, data: EmbedEventData): void {
    if (!this.#ready && (event === "ready" || event === "state")) {
      this.#ready = true;
      if (event === "state") this.#emit("ready", data);
      for (const command of this.#pending.splice(0)) this.#post(command);
    }
    if (event === "state") for (const resolve of this.#stateWaiters.splice(0)) resolve(data);
    if (isEventName(event)) this.#emit(event, data);
  }

  #emit(event: EmbedEventName, data: EmbedEventData): void {
    for (const listener of this.#listeners.get(event) ?? []) listener(data);
  }

  #send(command: Command): void {
    if (this.#ready) this.#post(command);
    else this.#pending.push(command);
  }

  #post(command: Command): void {
    this.#frame.contentWindow?.postMessage({ source: SOURCE, ...command }, this.#origin);
  }
}

const EVENT_NAMES: ReadonlySet<string> = new Set<EmbedEventName>([
  "ready",
  "play",
  "pause",
  "ended",
  "timeupdate",
  "seeking",
  "seeked",
  "volumechange",
  "ratechange",
  "waiting",
  "playing",
  "qualitychange",
  "progress",
  "chapterchange",
  "calltoaction",
  "error",
  "state",
]);

function isEventName(value: string): value is EmbedEventName {
  return EVENT_NAMES.has(value);
}
