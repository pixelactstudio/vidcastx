import "@videojs/html/video/player";
import "@videojs/html/video/skin";
import "@videojs/html/media/hlsjs-video";
import type { HlsJsVideoElement } from "@videojs/html/media/hlsjs-video";
import type { VideoPlayerElement } from "@videojs/html/video";

import type { PlaybackFailure, PlaybackMetadata } from "../core/metadata";
import type { ChapterCue } from "../core/tracks";
import type { PlayerChapter, PlayerErrorCode } from "./events";
import { fatalErrorAction, hlsErrorType } from "../core/hls-errors";
import {
  cssAspectRatio,
  FAILURE_MESSAGES,
  failureForStatus,
  parsePlaybackMetadata,
  PlaybackMetadataError,
} from "../core/metadata";
import { playbackEndpoints } from "../core/playback-api";
import { parseStartTime } from "../core/start-time";
import { chapterIndexAt, playerTracks } from "../core/tracks";
import { createViewBeacon } from "../core/view-beacon";
import { browserViewerId } from "../core/viewer-id";
import type { VidcastxChaptersElement } from "./chapters-menu";
import type { PlayerStore, TextTrackHandle } from "./player-store";
import { VidcastxChapterChangeEvent, VidcastxErrorEvent, VidcastxTimeUpdateEvent } from "./events";
import { playerStore } from "./player-store";
import { adoptStyles, PLAYER_CSS } from "./styles";

const HLS_MIME_TYPE = "application/vnd.apple.mpegurl";

/** Attributes that pick the video: changing one loads it again. */
const SOURCE_ATTRIBUTES = new Set(["playback-id", "token", "api-url"]);
/** Boolean attributes handed to the media element. */
const MEDIA_FLAGS = ["autoplay", "muted", "loop"] as const;

function chapterOf(chapters: readonly ChapterCue[], index: number): PlayerChapter | null {
  const cue = chapters[index];
  return cue ? { index, startTime: cue.startTime, endTime: cue.endTime ?? null, title: cue.text } : null;
}

/** Whether a failed fetch was this element cancelling it (a newer load, or the element leaving the page). */
function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * `<vidcastx-player playback-id="pb_…" api-url="https://api.example.com" token="…">`
 *
 * Loads a video's playback metadata from a VidcastX API and plays its HLS
 * stream in a Video.js v10 player: hls.js wherever Media Source Extensions
 * work, the browser's own HLS elsewhere (iOS). Chapters mark the timeline
 * and open from a menu, the storyboard previews frames while scrubbing, and
 * the settings menu carries captions, quality and speed. Counts one view
 * when playback starts.
 *
 * Attributes: `playback-id`, `api-url`, `token` (signed videos),
 * `start-time` (`90`, `1:30`, `1m30s`), `autoplay`, `muted`, `loop`,
 * `poster` (overrides the video's poster).
 *
 * Events: `play`, `pause`, `ended`, `timeupdate`, `chapterchange`, `error`.
 */
export class VidcastxPlayerElement extends HTMLElement {
  static readonly tagName = "vidcastx-player";

  static get observedAttributes(): string[] {
    return [...SOURCE_ATTRIBUTES, "start-time", "poster", ...MEDIA_FLAGS];
  }

  #player: VideoPlayerElement | null = null;
  #store: PlayerStore | null = null;
  #media: HlsJsVideoElement | null = null;
  #menu: VidcastxChaptersElement | null = null;
  #message: HTMLElement | null = null;
  /** Removes every listener and store subscription of the current build. */
  #built: AbortController | null = null;
  /** Cancels the metadata request of the current load. */
  #loading: AbortController | null = null;
  #loadQueued = false;
  #tracks: TextTrackHandle[] = [];
  #releaseControls: (() => void) | null = null;

  #metadata: PlaybackMetadata | null = null;
  #chapters: ChapterCue[] = [];
  #chapterIndex = -1;
  #reportView: (() => Promise<boolean>) | null = null;
  #attempts = { network: 0, media: 0 };
  /** Seconds to park the playhead at once the stream is known; null when there is nothing to do. */
  #pendingStart: number | null = null;

  connectedCallback(): void {
    const root = this.getRootNode();
    if (root instanceof Document || root instanceof ShadowRoot) adoptStyles(root, PLAYER_CSS);
    if (!this.#player) this.#build();
    this.#queueLoad();
  }

  disconnectedCallback(): void {
    this.#teardown();
  }

  attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
    if (previous === value || !this.#player) return;
    if (SOURCE_ATTRIBUTES.has(name)) {
      this.#queueLoad();
    } else if (name === "start-time") {
      this.#pendingStart = parseStartTime(value);
      this.#applyStartTime();
    } else if (name === "poster") {
      this.#syncPoster();
    } else {
      this.#syncMediaFlag(name);
    }
  }

  // ─── Attributes as properties ───────────────────────────────────────

  get playbackId(): string | null {
    return this.getAttribute("playback-id");
  }

  set playbackId(value: string | null) {
    this.#setOrRemove("playback-id", value);
  }

  get token(): string | null {
    return this.getAttribute("token");
  }

  set token(value: string | null) {
    this.#setOrRemove("token", value);
  }

  get apiUrl(): string | null {
    return this.getAttribute("api-url");
  }

  set apiUrl(value: string | null) {
    this.#setOrRemove("api-url", value);
  }

  get startTime(): string | null {
    return this.getAttribute("start-time");
  }

  set startTime(value: string | number | null) {
    this.#setOrRemove("start-time", typeof value === "number" ? String(value) : value);
  }

  get poster(): string | null {
    return this.getAttribute("poster");
  }

  set poster(value: string | null) {
    this.#setOrRemove("poster", value);
  }

  get autoplay(): boolean {
    return this.hasAttribute("autoplay");
  }

  set autoplay(value: boolean) {
    this.toggleAttribute("autoplay", value);
  }

  get muted(): boolean {
    return this.#media?.muted ?? this.hasAttribute("muted");
  }

  set muted(value: boolean) {
    this.toggleAttribute("muted", value);
    if (this.#media) this.#media.muted = value;
  }

  get loop(): boolean {
    return this.hasAttribute("loop");
  }

  set loop(value: boolean) {
    this.toggleAttribute("loop", value);
  }

  // ─── Playback API ───────────────────────────────────────────────────

  /** The loaded video's playback metadata, or null before it loads or when it could not. */
  get metadata(): PlaybackMetadata | null {
    return this.#metadata;
  }

  /** The loaded video's chapters, in order. */
  get chapters(): PlayerChapter[] {
    return this.#chapters.flatMap((_, index) => chapterOf(this.#chapters, index) ?? []);
  }

  /** The playhead, in seconds. Setting it seeks. */
  get currentTime(): number {
    return this.#media?.currentTime ?? 0;
  }

  set currentTime(seconds: number) {
    if (this.#media) this.#media.currentTime = seconds;
  }

  /** Seconds; `NaN` until the stream is known. */
  get duration(): number {
    return this.#media?.duration ?? Number.NaN;
  }

  get paused(): boolean {
    return this.#media?.paused ?? true;
  }

  async play(): Promise<void> {
    await this.#media?.play();
  }

  pause(): void {
    this.#media?.pause();
  }

  /** Jumps to `seconds` and, unless `play` is false, starts playing (the chapters menu and transcripts use this). */
  seekTo(seconds: number, options: { play?: boolean } = {}): void {
    const media = this.#media;
    if (!media) return;
    media.currentTime = Math.max(0, seconds);
    if (options.play === false) return;
    media.play().catch((error: unknown) => {
      // A browser refusing to start (autoplay policy) leaves the video parked at the new time.
      console.warn("vidcastx-player: could not start playback after seeking", error);
    });
  }

  /** Loads the video again, for example after a new token was set without changing the attribute. */
  reload(): void {
    this.#queueLoad();
  }

  // ─── Building ───────────────────────────────────────────────────────

  #build(): void {
    const built = new AbortController();
    const { signal } = built;
    this.#built = built;

    const player = document.createElement("video-player");
    const skin = document.createElement("video-skin");
    const media = document.createElement("hlsjs-video");
    media.setAttribute("playsinline", "");
    const menu = document.createElement("vidcastx-chapters");
    skin.append(media, menu);
    player.append(skin);

    const message = document.createElement("div");
    message.className = "vidcastx-message";
    message.setAttribute("role", "alert");
    message.hidden = true;
    this.replaceChildren(player, message);

    this.#player = player;
    this.#media = media;
    this.#menu = menu;
    this.#message = message;
    for (const flag of MEDIA_FLAGS) this.#syncMediaFlag(flag);

    const on = (target: EventTarget, type: string, listener: (event: Event) => void) => {
      target.addEventListener(type, listener, { signal });
    };
    on(media, "play", () => {
      this.#onPlay();
    });
    on(media, "pause", () => {
      this.dispatchEvent(new Event("pause"));
    });
    on(media, "ended", () => {
      this.dispatchEvent(new Event("ended"));
    });
    on(media, "timeupdate", () => {
      this.#onTimeUpdate();
    });
    on(media, "loadedmetadata", () => {
      this.#applyStartTime();
    });
    on(media, "error", () => {
      this.#onMediaError();
    });
    menu.addEventListener(
      "vidcastx-chapter-select",
      (event) => {
        this.seekTo(event.detail.startTime);
      },
      { signal },
    );

    const store = playerStore(player);
    this.#store = store;
    if (!store) {
      console.error("vidcastx-player: <video-player> has no store, so chapters and thumbnails are off");
      return;
    }
    const syncMenuVisibility = () => {
      menu.toggleAttribute("data-hidden", !store.controlsVisible && !menu.open);
    };
    menu.onOpenChange = (open) => {
      this.#releaseControls?.();
      this.#releaseControls = open ? store.requestControlsLock() : null;
      syncMenuVisibility();
    };
    const unsubscribe = store.subscribe(syncMenuVisibility);
    signal.addEventListener("abort", unsubscribe, { once: true });
    syncMenuVisibility();
  }

  #teardown(): void {
    this.#loading?.abort();
    this.#loading = null;
    this.#clearVideo();
    this.#releaseControls?.();
    this.#releaseControls = null;
    this.#built?.abort();
    this.#built = null;
    if (this.#menu) this.#menu.onOpenChange = null;
    this.replaceChildren();
    this.#player = null;
    this.#store = null;
    this.#media = null;
    this.#menu = null;
    this.#message = null;
  }

  // ─── Loading ────────────────────────────────────────────────────────

  /** Loads once per task, however many source attributes changed together. */
  #queueLoad(): void {
    if (this.#loadQueued) return;
    this.#loadQueued = true;
    queueMicrotask(() => {
      this.#loadQueued = false;
      if (!this.isConnected || !this.#player) return;
      this.#load().catch((error: unknown) => {
        console.error("vidcastx-player: could not load the video", error);
        this.#fail("unavailable");
      });
    });
  }

  async #load(): Promise<void> {
    this.#loading?.abort();
    const loading = new AbortController();
    this.#loading = loading;
    this.#clearVideo();

    const { playbackId, apiUrl } = this;
    if (!playbackId || !apiUrl) return;

    let endpoints: ReturnType<typeof playbackEndpoints>;
    try {
      endpoints = playbackEndpoints(apiUrl, playbackId, this.token);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      console.error("vidcastx-player: unusable attributes", error);
      this.#report("invalid-attributes", error.message);
      return;
    }

    const metadata = await this.#fetchMetadata(endpoints.metadata, loading.signal);
    if (!metadata || loading.signal.aborted) return;
    this.#show(metadata, endpoints.views);
  }

  /** The metadata, or null after reporting why there is none (or when the load was cancelled). */
  async #fetchMetadata(url: string, signal: AbortSignal): Promise<PlaybackMetadata | null> {
    try {
      const response = await fetch(url, { signal, credentials: "omit", headers: { accept: "application/json" } });
      if (!response.ok) {
        this.#fail(failureForStatus(response.status));
        return null;
      }
      return parsePlaybackMetadata(await response.json());
    } catch (error) {
      if (isAbort(error)) return null;
      if (error instanceof TypeError || error instanceof SyntaxError || error instanceof PlaybackMetadataError) {
        // TypeError: the API could not be reached (network, CORS). The others: it answered something else.
        console.error("vidcastx-player: could not load the playback metadata", error);
        this.#fail("unavailable");
        return null;
      }
      throw error;
    }
  }

  #show(metadata: PlaybackMetadata, viewsUrl: string): void {
    const player = this.#player;
    const media = this.#media;
    const menu = this.#menu;
    if (!player || !media || !menu) return;

    this.#metadata = metadata;
    const ratio = cssAspectRatio(metadata.aspectRatio);
    if (ratio) this.style.setProperty("--vidcastx-video-aspect-ratio", ratio);
    else this.style.removeProperty("--vidcastx-video-aspect-ratio");
    player.setAttribute("content-title", metadata.title);
    this.#syncPoster();

    if (!metadata.playbackUrl) {
      this.#fail("not-ready");
      return;
    }

    const tracks = playerTracks(metadata);
    const store = this.#store;
    if (store && tracks.chapters.length > 0) {
      this.#tracks.push(store.addTextTrack({ kind: "chapters", cues: tracks.chapters }));
    }
    if (store && tracks.thumbnailsSrc) {
      this.#tracks.push(
        store.addTextTrack({ kind: "metadata", label: "thumbnails", src: tracks.thumbnailsSrc }),
      );
    }
    this.#chapters = tracks.chapters;
    menu.setChapters(tracks.chapters);

    this.#reportView = createViewBeacon({ url: viewsUrl, viewerId: () => browserViewerId() });
    this.#pendingStart = parseStartTime(this.startTime);
    this.#hideMessage();
    media.source = { src: metadata.playbackUrl, type: HLS_MIME_TYPE };
  }

  /** Forgets the current video: its tracks, chapters, source and per-video state. */
  #clearVideo(): void {
    for (const track of this.#tracks) track.remove();
    this.#tracks = [];
    this.#metadata = null;
    this.#chapters = [];
    this.#chapterIndex = -1;
    this.#reportView = null;
    this.#attempts = { network: 0, media: 0 };
    this.#pendingStart = null;
    this.#menu?.setChapters([]);
    if (this.#media?.source) this.#media.source = null;
    this.#hideMessage();
  }

  // ─── Media events ───────────────────────────────────────────────────

  #onPlay(): void {
    void this.#reportView?.();
    this.dispatchEvent(new Event("play"));
  }

  #onTimeUpdate(): void {
    const media = this.#media;
    if (!media) return;
    this.dispatchEvent(new VidcastxTimeUpdateEvent(media.currentTime, media.duration));

    const index = chapterIndexAt(this.#chapters, media.currentTime);
    if (index === this.#chapterIndex) return;
    this.#chapterIndex = index;
    this.#menu?.setCurrent(index);
    this.dispatchEvent(new VidcastxChapterChangeEvent(chapterOf(this.#chapters, index)));
  }

  /** Parks the playhead at `start-time` once the stream knows its duration. */
  #applyStartTime(): void {
    const media = this.#media;
    if (!media || this.#pendingStart === null || media.readyState < HTMLMediaElement.HAVE_METADATA) return;
    media.currentTime = this.#pendingStart;
    this.#pendingStart = null;
  }

  /**
   * A fatal playback error: network blips are retried a few times and a
   * decoder hiccup is recovered once (hls.js only); anything else is shown.
   */
  #onMediaError(): void {
    const media = this.#media;
    if (!media) return;
    const engine = media.engine;
    const action = fatalErrorAction(hlsErrorType(media.error), this.#attempts);
    if (engine && action === "retry-load") {
      this.#attempts.network += 1;
      this.#store?.dismissError();
      engine.startLoad();
      return;
    }
    if (engine && action === "recover-media") {
      this.#attempts.media += 1;
      this.#store?.dismissError();
      engine.recoverMediaError();
      return;
    }
    console.error("vidcastx-player: the video could not be played", media.error);
    this.dispatchEvent(new VidcastxErrorEvent("playback", "The video could not be played."));
  }

  // ─── Helpers ────────────────────────────────────────────────────────

  /** Hands `autoplay`, `muted` or `loop` to the media element (attribute and live property). */
  #syncMediaFlag(flag: string): void {
    const media = this.#media;
    if (!media) return;
    const on = this.hasAttribute(flag);
    media.toggleAttribute(flag, on);
    if (flag === "muted") media.muted = on;
    if (flag === "loop") media.loop = on;
  }

  #syncPoster(): void {
    const poster = this.poster ?? this.#metadata?.posterUrl ?? null;
    this.#setOrRemove("poster", poster, this.#player);
  }

  /** Shows a failure over the player and reports it. */
  #fail(failure: PlaybackFailure): void {
    this.#report(failure, FAILURE_MESSAGES[failure]);
  }

  #report(code: PlayerErrorCode, message: string): void {
    if (this.#message) {
      this.#message.textContent = message;
      this.#message.hidden = false;
    }
    this.dispatchEvent(new VidcastxErrorEvent(code, message));
  }

  #hideMessage(): void {
    if (!this.#message) return;
    this.#message.hidden = true;
    this.#message.textContent = "";
  }

  /** Sets an attribute, or removes it for anything but a string (frameworks may assign `undefined`). */
  #setOrRemove(name: string, value: string | null, element: Element | null = this): void {
    if (!element) return;
    if (typeof value === "string") element.setAttribute(name, value);
    else element.removeAttribute(name);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "vidcastx-player": VidcastxPlayerElement;
  }
}
