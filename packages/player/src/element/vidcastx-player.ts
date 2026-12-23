import "@videojs/html/video/player";
import "@videojs/html/live-video/player";
import "@videojs/html/media/hlsjs-video";
import type { LiveVideoPlayerElement } from "@videojs/html/live-video";
import type { HlsJsVideoElement } from "@videojs/html/media/hlsjs-video";
import type { VideoPlayerElement } from "@videojs/html/video";

import type { CallToAction } from "../core/calls-to-action";
import type { EndScreen } from "../core/end-screen";
import type { LiveRecording, LiveView } from "../core/live";
import type { PlayerMessage } from "../core/message";
import type { PlaybackFailure, PlaybackMetadata } from "../core/metadata";
import type { CaptionsPreference } from "../core/options";
import type { PlaybackEndpoints } from "../core/playback-api";
import type { ResumeState } from "../core/resume";
import type { ChapterCue } from "../core/tracks";
import type { WatchMeter } from "../core/watch-meter";
import type { WhepSession } from "../core/whep";
import type { VidcastxDvrBarElement } from "./dvr-bar";
import type { PlayerChapter, PlayerErrorCode, PlayerLiveState } from "./events";
import type { IconName } from "./icons";
import type { MenuChoice } from "./menu";
import type { PlayerStore, TextTrackHandle } from "./player-store";
import type { SkinParts, VidcastxSkinElement } from "./skin";
import { endCallToAction, overlayAt } from "../core/calls-to-action";
import { dvrBar, dvrSeekPosition, HlsResume, seekWindow, webrtcDvrBar, webrtcSeekBehind } from "../core/dvr";
import { endScreen } from "../core/end-screen";
import { fatalErrorAction, hlsErrorStatus, hlsErrorType, hlsManifestFailed, RecoveryBudget } from "../core/hls-errors";
import {
  LIVE_MESSAGES,
  liveHlsSource,
  livePollDelay,
  liveTransport,
  liveView,
  MAX_RECONNECT_ATTEMPTS,
  needsLiveReload,
  reconnectDelay,
  shouldStartLive,
} from "../core/live";
import { messageText } from "../core/message";
import {
  cssAspectRatio,
  FAILURE_MESSAGES,
  failureForStatus,
  parsePlaybackMetadata,
  PlaybackMetadataError,
} from "../core/metadata";
import {
  autoResolution,
  crossedMilestones,
  parseAccentColor,
  parseCaptionsPreference,
  parseMaxResolution,
  parsePlaybackRate,
  parsePreload,
  pickCaptionTrack,
  reachedEnd,
} from "../core/options";
import { playbackEndpoints } from "../core/playback-api";
import { pickResume, sourceKey } from "../core/resume";
import { AUTO, OFF, settingsFor } from "../core/settings";
import { parseStartTime } from "../core/start-time";
import { textOn } from "../core/text-on";
import { chapterIndexAt, formatTimestamp, playerTracks } from "../core/tracks";
import { createViewBeacon } from "../core/view-beacon";
import { browserViewerId, pageViewerId } from "../core/viewer-id";
import { createWatchMeter, watchUrl } from "../core/watch-meter";
import { startWhep, supportsWebRtc, WhepError } from "../core/whep";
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
} from "./events";
import { iconMarkup } from "./icons";
import {
  isPictureInPicture,
  liveEdgeStart,
  playerStore,
  seekableRanges,
  settingsState,
  storeAction,
} from "./player-store";
import { adoptStyles, CUE_CSS, PLAYER_CSS } from "./styles";

const HLS_MIME_TYPE = "application/vnd.apple.mpegurl";

/** Attributes that pick the video: changing one loads it again. */
const SOURCE_ATTRIBUTES = new Set(["playback-id", "token", "api-url"]);
/** Boolean attributes handed to the media element. */
const MEDIA_FLAGS = ["autoplay", "muted", "loop"] as const;
/** Presentation options, applied without loading the video again. */
const OPTION_ATTRIBUTES = [
  "default-captions",
  "accent-color",
  "no-controls",
  "end-time",
  "preload",
  "max-resolution",
  "playback-rate",
  "menu-action",
  "menu-links",
  "resume-time",
  "no-title",
] as const;
/** Tracking options: read when a video loads. */
const TRACKING_ATTRIBUTES = ["disable-tracking", "disable-viewer-id"] as const;
/** Media events the element passes on as they are. */
const FORWARDED_EVENTS = ["seeking", "seeked", "ratechange", "volumechange", "waiting", "playing"] as const;
/** The picture of each live screen. */
const LIVE_ICONS: Record<keyof typeof LIVE_MESSAGES, IconName> = {
  waiting: "broadcast",
  reconnecting: "offline",
  ended: "broadcast",
  disabled: "broadcast",
};
/** The picture of each failure's screen. */
const FAILURE_ICONS: Record<PlaybackFailure, IconName> = {
  "not-found": "film",
  "needs-token": "lock",
  "bad-token": "clock",
  "not-ready": "film",
  unavailable: "alert",
};
/** Failures that asking again can get past. */
const RETRYABLE: ReadonlySet<PlayerErrorCode> = new Set(["not-found", "not-ready", "unavailable", "playback"]);

/** The Video.js preset the element renders: the on-demand player, or the live one (live button, no duration). */
type PlayerKind = "video" | "live";

/**
 * Where to pick a video up again after it loads afresh (a new token, `reload()`, or expired
 * segment URLs): the same source, the playhead, whether it was playing, and what carries over.
 */
interface ResumePoint extends ResumeState {
  /** Kept when the reload is itself a recovery, so a broken source cannot reload forever. */
  budget: RecoveryBudget | null;
  /** The view already counted for this page. */
  reportView: (() => Promise<boolean>) | null;
}

/** The answer to a metadata request. */
type MetadataResult =
  | { kind: "ok"; metadata: PlaybackMetadata }
  | { kind: "failed"; failure: PlaybackFailure }
  | { kind: "aborted" };

/** What a screen over the video says, and what its button does. */
interface Screen {
  icon: IconName;
  message: PlayerMessage;
  action?: { label: string; icon?: IconName; run: () => void };
}

/** Static markup of `./icons` as an element. */
function icon(name: IconName): Element {
  const holder = document.createElement("template");
  holder.innerHTML = iconMarkup(name);
  const element = holder.content.firstElementChild;
  if (!element) throw new TypeError(`vidcastx-player: there is no icon ${name}`);
  return element;
}

function textElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function button(className: string, text: string, onClick: () => void, iconName?: IconName): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  if (iconName) element.append(icon(iconName));
  if (text !== "") element.append(textElement("span", "button-text", text));
  element.addEventListener("click", onClick);
  return element;
}

function renderScreen(container: HTMLElement, { icon: name, message, action }: Screen): void {
  const words = textElement("div", "screen-words", "");
  words.append(textElement("p", "screen-title", message.title));
  if (message.text !== undefined) words.append(textElement("p", "screen-text", message.text));
  const parts: Element[] = [icon(name), words];
  if (action) parts.push(button("button screen-action", action.label, action.run, action.icon));
  container.replaceChildren(...parts);
}

function hiddenElement(className: string): HTMLDivElement {
  const element = document.createElement("div");
  element.className = className;
  element.hidden = true;
  return element;
}

function chapterOf(chapters: readonly ChapterCue[], index: number): PlayerChapter | null {
  const cue = chapters[index];
  return cue ? { index, startTime: cue.startTime, endTime: cue.endTime ?? null, title: cue.text } : null;
}

/** How a live stream reaches the viewer: WebRTC (sub-second) or HLS. */
type LiveTransport = "webrtc" | "hls";

/** The media element's own `<video>` (in its shadow root), which a WebRTC stream plays in. */
function nativeVideo(media: HTMLElement): HTMLVideoElement | null {
  return media.shadowRoot?.querySelector("video") ?? media.querySelector("video");
}

/** A media element's time ranges as `[start, end]` pairs. */
function rangesOf(ranges: TimeRanges): [number, number][] {
  return Array.from({ length: ranges.length }, (_, index): [number, number] => [
    ranges.start(index),
    ranges.end(index),
  ]);
}

/** Whether a failed fetch was this element cancelling it (a newer load, or the element leaving the page). */
function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * `<vidcastx-player playback-id="pb_…" api-url="https://api.example.com" token="…">`
 *
 * Loads a video's playback metadata from a Vidcastx API and plays its HLS
 * stream with Video.js v10: hls.js wherever Media Source Extensions work,
 * the browser's own HLS elsewhere (iOS). The controls are the player's own
 * skin (`./skin`): chapters mark the timeline and open from their name in
 * the bar, the storyboard previews frames while scrubbing, and the settings
 * menu carries captions, audio, quality and speed. Its size picks the layout
 * (from 512 px, compact, and small under 360 px). Counts one view when
 * playback starts.
 *
 * A live stream's playback ID plays in live mode: a live badge that goes
 * back to the live edge, no duration, a waiting screen until the stream
 * starts (it then plays by itself), reconnection after a drop, an ended
 * screen that switches to the recording once it is ready, and a disabled
 * screen. The element's `data-live-state` attribute and its
 * `livestatechange` event follow the state. A stream with a DVR window also
 * gets a seek bar over the part of the stream the viewer can go back to;
 * the live badge returns to live. A stream that offers WebRTC (`webrtcUrl`)
 * plays over it, sub-second, and over HLS when WebRTC cannot connect or the
 * viewer seeks back; `data-transport` (`webrtc` or `hls`) says which.
 *
 * Attributes: `playback-id`, `api-url`, `token` (signed videos),
 * `start-time` (`90`, `1:30`, `1m30s`), `end-time` (pauses there), `autoplay`,
 * `muted`, `loop`, `poster` (overrides the video's poster), `default-captions`
 * (a language such as `en`, or `off`), `accent-color` (hex), `no-controls`,
 * `no-title`, `menu-action` (the label of one more settings row, which fires
 * `menuaction`), `menu-links` (labels of link rows above it, one per line; they
 * fire `menuaction` too), `resume-time` (offers to continue there; `resumechoice`
 * says what the viewer chose), `preload` (`none`, `metadata`, `auto`), `max-resolution` (such as `720`),
 * `playback-rate` (the speed to start at), `disable-tracking` (counts no view)
 * and `disable-viewer-id` (counts the view without storing a viewer ID).
 * `end-screen` shows Replay when the video ends; `next-playback-id` (with
 * `next-title` and, for a signed video, `next-token`) adds "Up next", which
 * fires a cancelable `next` event and then loads and plays that video.
 * The video's calls to action (from the playback metadata) show over the
 * video for their time range, and on the end screen; the viewer can close an
 * overlay, and a click fires `calltoaction`.
 *
 * Events: `play`, `pause`, `ended`, `timeupdate`, `seeking`, `seeked`,
 * `ratechange`, `volumechange`, `waiting` (buffering), `playing`,
 * `qualitychange`, `milestone` (25, 50, 75 and 100 percent), `chapterchange`,
 * `error`, `livestatechange`, `next`, `calltoaction`, `menuaction`,
 * `resumechoice`. While the controls are off the picture the element has
 * `data-controls-hidden`, so a page can take its own overlay away with them.
 */
export class VidcastxPlayerElement extends HTMLElement {
  static readonly tagName = "vidcastx-player";

  static get observedAttributes(): string[] {
    return [...SOURCE_ATTRIBUTES, "start-time", "poster", ...MEDIA_FLAGS, ...OPTION_ATTRIBUTES, ...TRACKING_ATTRIBUTES];
  }

  #player: VideoPlayerElement | LiveVideoPlayerElement | null = null;
  #kind: PlayerKind | null = null;
  #store: PlayerStore | null = null;
  #media: HlsJsVideoElement | null = null;
  #skin: VidcastxSkinElement | null = null;
  #parts: SkinParts | null = null;
  #message: HTMLElement | null = null;
  #liveScreen: HTMLElement | null = null;
  /** Replay and "Up next" after a video ends (`end-screen`, `next-playback-id`). */
  #endScreen: HTMLElement | null = null;
  /** The call to action shown over the video, if any. */
  #ctaOverlay: HTMLElement | null = null;
  /** The ID of the overlay on show; null for none. */
  #ctaShown: string | null = null;
  /** Overlays the viewer closed, which stay closed for this video. */
  #ctaDismissed = new Set<string>();
  /** "You stopped at 3:21", for `resume-time`. */
  #resumePrompt: HTMLElement | null = null;
  /** Whether the viewer answered the prompt, or started the video without it. */
  #resumeAnswered = false;
  /** Shown in place of the video while it plays in picture in picture. */
  #pipScreen: HTMLElement | null = null;
  /** Start playing as soon as the next video loads (the viewer picked it on the end screen). */
  #playWhenLoaded = false;
  /** The DVR seek bar (live streams only). */
  #dvr: VidcastxDvrBarElement | null = null;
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
  /** Measures how long the video on show is played (MKT-01); null for live streams or without tracking. */
  #watchMeter: WatchMeter | null = null;
  #budget = new RecoveryBudget();
  /** What the next load of the same source resumes from; set by a recovery or a failed reload. */
  #resume: ResumePoint | null = null;
  /** Seconds to park the playhead at once the stream is known; null when there is nothing to do. */
  #pendingStart: number | null = null;
  /** Progress milestones (percent) already reported for the video on show. */
  #milestones = new Set<number>();
  /** Whether playback already stopped at `end-time` (it does once, until the viewer seeks back before it). */
  #stoppedAtEnd = false;
  /** Whether `default-captions` was applied to the video on show. */
  #captionsApplied = false;
  /** The rendition height last reported by `qualitychange`. */
  #renditionHeight = 0;
  /** Track lists that already call `#applyCaptions` when a track arrives. */
  #watchedTracks = new WeakSet<TextTrackList>();

  /** `api-url|playback-id` of the video on show, for picking it up again after a reload. */
  #loadedSource: string | null = null;
  /** The routes of the playback ID being shown, for polling a live stream. */
  #endpoints: PlaybackEndpoints | null = null;
  /** The live stream's state for the viewer; null for a video. */
  #liveState: PlayerLiveState | null = null;
  /** What the last live metadata said to show. */
  #liveView: LiveView | null = null;
  /** The next live poll or reconnect. */
  #liveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Reconnects in a row that have not led to playback yet. */
  #reconnects = 0;
  /** Whether the viewer was watching (not paused), so playback resumes after a drop. */
  #viewerWasPlaying = false;
  /** Cancels a pending "start once the live stream can play". */
  #startWhenReady: AbortController | null = null;
  /** The WebRTC session the live stream plays from; null over HLS. */
  #whep: WhepSession<MediaStream> | null = null;
  /** Cancels a WebRTC start in progress. */
  #whepStarting: AbortController | null = null;
  /**
   * WebRTC could not start for this stream, or the viewer went back into its DVR window (WebRTC has no
   * past): it plays over HLS until it loads again.
   */
  #stayOnHls = false;
  /** Cancels a pending "move the HLS playhead back", after the viewer went back from WebRTC. */
  #resumeBehind: AbortController | null = null;

  connectedCallback(): void {
    const root = this.getRootNode();
    if (root instanceof Document || root instanceof ShadowRoot) adoptStyles(root, PLAYER_CSS);
    if (!this.#player) this.#build(this.#kind ?? "video");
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
      if (this.#isLive()) return;
      this.#pendingStart = parseStartTime(value);
      this.#applyStartTime();
    } else if (name === "poster") {
      this.#syncPoster();
    } else if (name === "resume-time") {
      this.#resumeAnswered = false;
      this.#syncResumePrompt();
    } else if (isOptionAttribute(name)) {
      this.#syncOption(name);
    } else if (isMediaFlag(name)) {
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

  get defaultCaptions(): string | null {
    return this.getAttribute("default-captions");
  }

  set defaultCaptions(value: string | null) {
    this.#setOrRemove("default-captions", value);
  }

  get accentColor(): string | null {
    return this.getAttribute("accent-color");
  }

  set accentColor(value: string | null) {
    this.#setOrRemove("accent-color", value);
  }

  get endTime(): string | null {
    return this.getAttribute("end-time");
  }

  set endTime(value: string | number | null) {
    this.#setOrRemove("end-time", typeof value === "number" ? String(value) : value);
  }

  // ─── Playback API ───────────────────────────────────────────────────

  /** 0 to 1. */
  get volume(): number {
    return this.#media?.volume ?? 1;
  }

  set volume(value: number) {
    if (this.#media) this.#media.volume = Math.min(1, Math.max(0, value));
  }

  get playbackRate(): number {
    return this.#media?.playbackRate ?? 1;
  }

  set playbackRate(value: number) {
    if (this.#media) this.#media.playbackRate = value;
  }

  /**
   * The loaded video's playback metadata, or null before it loads or when it could not. For a
   * live stream, its latest metadata; once an ended stream switches to its recording, the recording's.
   */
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
    this.#cancelResume();
    if (this.#media) this.#media.currentTime = seconds;
  }

  /** Seconds; `NaN` until the stream is known, `Infinity` for a live stream. */
  get duration(): number {
    return this.#media?.duration ?? Number.NaN;
  }

  get paused(): boolean {
    return this.#media?.paused ?? true;
  }

  /**
   * Where a live stream stands: `waiting`, `live`, `reconnecting`, `ended`, `disabled`, or
   * `recording` once its recording plays instead. Null for a video.
   */
  get liveState(): PlayerLiveState | null {
    return this.#liveState;
  }

  /** How the live stream plays right now: `webrtc`, `hls`, or null when it does not (and for a video). */
  get transport(): LiveTransport | null {
    const value = this.dataset.transport;
    return value === "webrtc" || value === "hls" ? value : null;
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
    this.#cancelResume();
    media.currentTime = Math.max(0, seconds);
    if (options.play === false) return;
    media.play().catch((error: unknown) => {
      // A browser refusing to start (autoplay policy) leaves the video parked at the new time.
      console.warn("vidcastx-player: could not start playback after seeking", error);
    });
  }

  /**
   * Loads the video again, for example after a new token was set without changing the attribute.
   * A video picks up where it was, playing if it was.
   */
  reload(): void {
    this.#queueLoad();
  }

  // ─── Building ───────────────────────────────────────────────────────

  #build(kind: PlayerKind): void {
    const built = new AbortController();
    const { signal } = built;
    this.#built = built;
    this.#kind = kind;

    const live = kind === "live";
    const player = document.createElement(live ? "live-video-player" : "video-player");
    const skin = document.createElement("vidcastx-skin");
    const parts = skin.setup(live);
    const media = document.createElement("hlsjs-video");
    media.setAttribute("playsinline", "");
    // A live stream buffers in full from the start: with the default `metadata`, hls.js loads one
    // segment and then waits for `play()` (see `#playLive` for when the player calls it).
    if (live) media.setAttribute("preload", "auto");
    else this.#syncPreload(media);
    // Only a live stream has the DVR bar; it stays hidden unless the stream has a DVR window.
    const dvr = live ? document.createElement("vidcastx-dvr-bar") : null;
    dvr?.setAttribute("slot", "dvr");
    skin.append(media, ...(dvr ? [dvr] : []));
    if (media.shadowRoot) adoptStyles(media.shadowRoot, CUE_CSS);
    player.append(skin);

    const message = hiddenElement("screen vidcastx-message");
    message.setAttribute("role", "alert");
    const liveScreen = hiddenElement("screen vidcastx-live-screen");
    liveScreen.setAttribute("role", "status");
    const endScreenElement = hiddenElement("screen end vidcastx-end-screen");
    const pipScreen = hiddenElement("screen vidcastx-pip-screen");
    const ctaOverlay = hiddenElement("card vidcastx-cta");
    const resumePrompt = hiddenElement("card vidcastx-resume");
    resumePrompt.setAttribute("role", "group");
    resumePrompt.setAttribute("aria-label", "Resume");
    for (const layer of [ctaOverlay, resumePrompt, endScreenElement, pipScreen, liveScreen, message]) skin.layer(layer);
    this.replaceChildren(player);

    this.#player = player;
    this.#skin = skin;
    this.#parts = parts;
    this.#media = media;
    this.#message = message;
    this.#liveScreen = liveScreen;
    this.#endScreen = endScreenElement;
    this.#pipScreen = pipScreen;
    this.#ctaOverlay = ctaOverlay;
    this.#resumePrompt = resumePrompt;
    this.#dvr = dvr;
    this.#mirrorControls(parts.container, signal);
    for (const flag of MEDIA_FLAGS) this.#syncMediaFlag(flag);
    this.#syncAccentColor();
    this.#syncControls();
    this.#syncTitle();

    const on = (target: EventTarget, type: string, listener: (event: Event) => void) => {
      target.addEventListener(type, listener, { signal });
    };
    on(media, "play", () => {
      this.#onPlay();
    });
    // Closing or leaving the page: send the watch time gathered since the last report.
    on(window, "pagehide", () => {
      this.#watchMeter?.flush();
    });
    on(media, "pause", () => {
      this.#watchMeter?.flush(media.ended);
      // Reaching the end pauses the media too: a live playlist ends (EXT-X-ENDLIST) when the
      // encoder drops. That is not the viewer pausing, so a returning stream still starts again.
      if (!media.ended) this.#viewerWasPlaying = false;
      this.dispatchEvent(new Event("pause"));
    });
    on(media, "playing", () => {
      this.#reconnects = 0;
    });
    on(media, "ended", () => {
      this.#watchMeter?.flush(true);
      this.dispatchEvent(new Event("ended"));
      this.#showEndScreen();
    });
    on(media, "seeking", () => {
      this.#hideEndScreen();
    });
    on(media, "timeupdate", () => {
      if (!media.paused) this.#watchMeter?.progressed(media.currentTime, media.duration);
      this.#onTimeUpdate();
      this.#syncDvr();
    });
    on(media, "loadedmetadata", () => {
      this.#playNextIfPicked(media);
      this.#applyStartTime();
      this.#applyPlaybackRate();
      this.#applyCaptions();
      this.#syncSoundOnly(media);
    });
    on(media, "seeked", () => {
      const end = parseStartTime(this.endTime);
      if (end === null || media.currentTime < end) this.#stoppedAtEnd = false;
    });
    on(media, "resize", () => {
      this.#syncSoundOnly(media);
      this.#onResize(media);
    });
    for (const type of FORWARDED_EVENTS) {
      on(media, type, () => {
        this.dispatchEvent(new Event(type));
      });
    }
    on(media, "loadstart", () => {
      // hls.js adds the stream's subtitle tracks to the inner <video> as it parses the playlist.
      const tracks = nativeVideo(media)?.textTracks;
      if (tracks && !this.#watchedTracks.has(tracks)) {
        this.#watchedTracks.add(tracks);
        on(tracks, "addtrack", () => {
          this.#applyCaptions();
        });
      }
    });
    on(media, "error", () => {
      this.#onMediaError();
    });
    dvr?.addEventListener(
      "vidcastx-dvr-seek",
      (event) => {
        this.#onDvrSeek(event.detail.time);
      },
      { signal },
    );
    on(parts.settingsButton, "click", () => {
      parts.menu.toggle("settings", parts.settingsButton);
    });
    const { chapter } = parts;
    if (chapter) {
      on(chapter.button, "click", () => {
        this.#openChapters(parts, chapter.button);
      });
    }
    parts.menu.onSelect = (choice) => {
      this.#onMenuChoice(choice);
    };

    const store = playerStore(player);
    this.#store = store;
    if (!store) {
      console.error("vidcastx-player: <video-player> has no store, so chapters and thumbnails are off");
      return;
    }
    parts.menu.onOpenChange = (open) => {
      this.#releaseControls?.();
      this.#releaseControls = open ? store.requestControlsLock() : null;
      parts.shield.hidden = !open;
    };
    const sync = () => {
      this.#syncMenu();
      this.#syncPictureInPicture();
      this.#syncDvr();
    };
    signal.addEventListener("abort", store.subscribe(sync), { once: true });
    sync();
  }

  #teardown(): void {
    this.#loading?.abort();
    this.#loading = null;
    this.#clearVideo();
    this.#unbuild();
  }

  /** Builds the player again as `kind` when it is the other preset. */
  #ensureBuilt(kind: PlayerKind): void {
    if (this.#kind === kind && this.#player) return;
    for (const track of this.#tracks) track.remove();
    this.#tracks = [];
    this.#unbuild();
    this.#build(kind);
  }

  /** Removes the rendered player, its listeners and its store subscriptions. */
  #unbuild(): void {
    this.#closeWebRtc();
    this.#startWhenReady?.abort();
    this.#startWhenReady = null;
    if (this.#parts) {
      this.#parts.menu.close();
      this.#parts.menu.onOpenChange = null;
      this.#parts.menu.onSelect = null;
    }
    this.#releaseControls?.();
    this.#releaseControls = null;
    this.#built?.abort();
    this.#built = null;
    this.replaceChildren();
    this.#player = null;
    this.#skin = null;
    this.#parts = null;
    this.#store = null;
    this.#media = null;
    this.#message = null;
    this.#liveScreen = null;
    this.#endScreen = null;
    this.#pipScreen = null;
    this.#ctaOverlay = null;
    this.#ctaShown = null;
    this.#resumePrompt = null;
    this.#dvr = null;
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
    const { playbackId, apiUrl } = this;
    const resume = this.#resumePoint(sourceKey(apiUrl, playbackId));
    this.#clearVideo();
    if (!playbackId || !apiUrl) return;

    let endpoints: PlaybackEndpoints;
    try {
      endpoints = playbackEndpoints(apiUrl, playbackId, this.token);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      console.error("vidcastx-player: unusable attributes", error);
      this.#report("invalid-attributes", { title: "Could not load the video", text: error.message }, error.message);
      return;
    }

    const result = await this.#requestMetadata(endpoints.metadata, loading.signal);
    if (result.kind === "aborted" || loading.signal.aborted) return;
    if (result.kind === "failed") {
      // Kept for the next load of this video: a renewed token picks up where the viewer was.
      this.#resume = resume;
      this.#fail(result.failure);
      return;
    }
    this.#endpoints = endpoints;
    if (result.metadata.live) this.#showLive(result.metadata, endpoints.views);
    else this.#show(result.metadata, endpoints.views, resume);
  }

  /**
   * Where a load of `source` picks up: what a recovery or a failed load left for it, or else the
   * video playing now when it is the same source (its token changed, or `reload()`). A live stream
   * and a different video start fresh.
   */
  #resumePoint(source: string): ResumePoint | null {
    const saved = this.#resume;
    this.#resume = null;
    const media = this.#media;
    const current =
      media && this.#loadedSource !== null && this.#liveState === null
        ? {
            source: this.#loadedSource,
            time: this.#playhead(media),
            playing: !media.paused,
            budget: null,
            reportView: this.#reportView,
          }
        : null;
    return pickResume(saved, source, current);
  }

  /** Where the viewer is, or will start once the video has loaded. */
  #playhead(media: HlsJsVideoElement): number {
    return this.#pendingStart ?? media.currentTime;
  }

  /** Asks the API for playback metadata; a refusal or an unusable answer becomes the failure to show. */
  async #requestMetadata(url: string, signal: AbortSignal): Promise<MetadataResult> {
    try {
      const response = await fetch(url, { signal, credentials: "omit", headers: { accept: "application/json" } });
      if (!response.ok) return { kind: "failed", failure: failureForStatus(response.status) };
      return { kind: "ok", metadata: parsePlaybackMetadata(await response.json()) };
    } catch (error) {
      if (isAbort(error)) return { kind: "aborted" };
      if (error instanceof TypeError || error instanceof SyntaxError || error instanceof PlaybackMetadataError) {
        // TypeError: the API could not be reached (network, CORS). The others: it answered something else.
        console.error("vidcastx-player: could not load the playback metadata", error);
        return { kind: "failed", failure: "unavailable" };
      }
      throw error;
    }
  }

  /** Title, poster and aspect ratio: shared by videos and live streams. */
  #present(metadata: PlaybackMetadata): void {
    this.#metadata = metadata;
    const ratio = cssAspectRatio(metadata.aspectRatio);
    if (ratio) this.style.setProperty("--vidcastx-video-aspect-ratio", ratio);
    else this.style.removeProperty("--vidcastx-video-aspect-ratio");
    this.#player?.setAttribute("content-title", metadata.title);
    this.#syncPoster();
  }

  #show(metadata: PlaybackMetadata, viewsUrl: string, resume: ResumePoint | null = null): void {
    this.#ensureBuilt("video");
    const media = this.#media;
    if (!media) return;
    this.#present(metadata);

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
      this.#tracks.push(store.addTextTrack({ kind: "metadata", label: "thumbnails", src: tracks.thumbnailsSrc }));
    }
    this.#chapters = tracks.chapters;
    this.#syncMenu();

    this.#reportView = resume ? resume.reportView : this.#viewBeacon(viewsUrl);
    this.#watchMeter = this.#meter(viewsUrl);
    if (resume?.budget) this.#budget = resume.budget;
    this.#pendingStart = resume ? resume.time : parseStartTime(this.startTime);
    this.#loadedSource = resume?.source ?? sourceKey(this.apiUrl, this.playbackId);
    this.#hideMessage();
    this.#syncResumePrompt();
    const cap = autoResolution(parseMaxResolution(this.getAttribute("max-resolution")));
    media.source = { src: metadata.playbackUrl, type: HLS_MIME_TYPE, ...(cap ? { maxAutoResolution: cap } : {}) };
    if (resume?.playing) this.#playOnceLoaded(media);
  }

  /** Plays as soon as the new source has its metadata (and the playhead is back in place). */
  #playOnceLoaded(media: HlsJsVideoElement): void {
    const signal = this.#built?.signal;
    media.addEventListener(
      "loadedmetadata",
      () => {
        media.play().catch((error: unknown) => {
          // The browser's autoplay policy: the viewer starts it again with the play button.
          console.warn("vidcastx-player: could not resume playback", error);
        });
      },
      { once: true, ...(signal ? { signal } : {}) },
    );
  }

  // ─── Live streams ───────────────────────────────────────────────────

  #isLive(): boolean {
    return this.#liveState !== null && this.#liveState !== "recording";
  }

  #showLive(metadata: PlaybackMetadata, viewsUrl: string): void {
    this.#ensureBuilt("live");
    this.#present(metadata);
    this.#reportView = this.#viewBeacon(viewsUrl);
    this.#hideMessage();
    this.#applyLive(liveView(metadata), false);
  }

  /**
   * Shows what the live metadata says: plays the stream (loading it when it was not already
   * playing, or when a reconnect asks for a fresh start), or stops it behind a screen. Then
   * schedules the next poll.
   */
  #applyLive(view: LiveView, reconnect: boolean): void {
    const media = this.#media;
    if (!media) return;
    // `recording` never precedes a live view: the recording is a video and ends live mode.
    const previous = this.#liveState === "recording" ? null : this.#liveState;
    this.#liveView = view;
    const start = shouldStartLive({ previous, autoplay: this.autoplay, viewerWasPlaying: this.#viewerWasPlaying });

    switch (view.kind) {
      case "live": {
        if (needsLiveReload(previous, reconnect) || !this.#hasLiveMedia()) this.#playLive(view, start);
        break;
      }
      case "reconnecting": {
        // Opened during a drop: try what the API still serves; a failure lands in the reconnect loop.
        if (view.playbackUrl && !this.#hasLiveMedia()) this.#playHls(view.playbackUrl, start);
        break;
      }
      case "ended": {
        this.#stopLiveMedia();
        if (view.recording) {
          this.#switchToRecording(view.recording).catch((error: unknown) => {
            console.error("vidcastx-player: could not switch to the recording", error);
          });
        }
        break;
      }
      case "waiting":
      case "disabled": {
        this.#stopLiveMedia();
        break;
      }
    }
    this.#setLiveState(view.kind);
    this.#scheduleLive(livePollDelay(view), false);
  }

  /** Whether the live stream is loaded, or loading, over either transport. */
  #hasLiveMedia(): boolean {
    return Boolean(this.#media?.source) || this.#whep !== null || this.#whepStarting !== null;
  }

  /** Plays the live stream over WebRTC when it is offered and has not failed here, else over HLS. */
  #playLive(view: { playbackUrl: string; webrtcUrl: string | null }, start: boolean): void {
    if (view.webrtcUrl !== null && liveTransport(view, !this.#stayOnHls && supportsWebRtc()) === "webrtc") {
      this.#playWebRtc(view.webrtcUrl, view.playbackUrl, start);
    } else {
      this.#playHls(view.playbackUrl, start);
    }
  }

  /**
   * Starts WebRTC playback. When it cannot start (blocked, refused, no connection in time), the
   * stream plays over HLS from `fallbackUrl` instead, and keeps doing so until it loads again.
   */
  #playWebRtc(url: string, fallbackUrl: string, start: boolean): void {
    const media = this.#media;
    if (!media) return;
    this.#startWhenReady?.abort();
    this.#startWhenReady = null;
    this.#store?.dismissError();
    this.#closeWebRtc();
    if (media.source) media.source = null;
    const starting = new AbortController();
    this.#whepStarting = starting;
    startWhep(url, {
      signal: starting.signal,
      createStream: () => new MediaStream(),
      onDisconnect: () => {
        this.#onWebRtcDisconnect();
      },
    })
      .then((session) => {
        if (starting.signal.aborted) {
          session.close();
          return;
        }
        this.#whepStarting = null;
        this.#attachWebRtc(session, start);
      })
      .catch((error: unknown) => {
        // Cancelled by a newer load or a stop: whatever replaced it is already playing.
        if (starting.signal.aborted) return;
        this.#whepStarting = null;
        console.warn("vidcastx-player: WebRTC playback failed, playing over HLS", error);
        this.#stayOnHls = true;
        this.#playHls(fallbackUrl, start);
      });
  }

  /** Plays a started WebRTC session in the media element's own video. */
  #attachWebRtc(session: WhepSession<MediaStream>, start: boolean): void {
    const media = this.#media;
    const video = media ? nativeVideo(media) : null;
    if (!media || !video) {
      session.close();
      throw new WhepError("unsupported", "the player has no video element to play WebRTC in");
    }
    this.#whep = session;
    video.srcObject = session.stream;
    this.#setTransport("webrtc");
    if (!start) return;
    media.play().catch((error: unknown) => {
      // The browser's autoplay policy: the viewer starts it with the play button instead.
      console.warn("vidcastx-player: could not start the live stream", error);
    });
  }

  /** An established WebRTC connection broke: reconnect, which tries WebRTC again. */
  #onWebRtcDisconnect(): void {
    if (!this.#whep) return;
    console.warn("vidcastx-player: the WebRTC connection was lost");
    this.#closeWebRtc();
    if (this.#isLive()) this.#reconnectLive();
  }

  /** Ends the WebRTC session (or its start) and takes its stream off the video. */
  #closeWebRtc(): void {
    this.#whepStarting?.abort();
    this.#whepStarting = null;
    const session = this.#whep;
    if (!session) return;
    this.#whep = null;
    const video = this.#media ? nativeVideo(this.#media) : null;
    if (video?.srcObject === session.stream) video.srcObject = null;
    session.close();
  }

  #setTransport(transport: LiveTransport | null): void {
    // The skin's live dot is red over WebRTC too, which has no seekable window to tell by.
    for (const element of this.#skin ? [this, this.#skin] : [this]) {
      if (transport === null) delete element.dataset.transport;
      else element.dataset.transport = transport;
    }
    this.#syncDvr();
  }

  /** The viewer picked a time on the DVR bar: seek there, moving from WebRTC to HLS to go back. */
  #onDvrSeek(time: number): void {
    const media = this.#media;
    if (!media) return;
    if (!this.#whep) {
      this.#cancelResume();
      const video = nativeVideo(media);
      const window = video ? seekWindow(rangesOf(video.seekable)) : null;
      // Clear of the window's start, where hls.js would join at the live edge instead (`dvrSeekPosition`).
      media.currentTime = window ? dvrSeekPosition(window, time) : time;
      return;
    }
    const behind = webrtcSeekBehind(this.#metadata?.dvrWindowSeconds ?? 0, time);
    const view = this.#liveView;
    if (behind === 0 || view?.kind !== "live") return;
    this.#stayOnHls = true;
    this.#playHls(view.playbackUrl, !media.paused, behind);
  }

  /**
   * Moves the HLS playhead `behind` seconds behind live, inside what the stream serves, and keeps it
   * there until the media is ready to play there: hls.js and Video.js's live support make their own
   * seeks to the live edge while the stream loads, before or after this one (`HlsResume`).
   */
  #resumeBehindLive(behind: number): void {
    const media = this.#media;
    if (!media) return;
    const pending = new AbortController();
    this.#resumeBehind = pending;
    const resume = new HlsResume(behind);
    const step = () => {
      const video = nativeVideo(media);
      if (!video) return;
      const ready = !video.seeking && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
      const action = resume.next(seekWindow(rangesOf(video.seekable)), video.currentTime, ready);
      if (action.kind === "seek") media.currentTime = action.to;
      else if (action.kind === "done") this.#cancelResume();
    };
    for (const type of ["loadedmetadata", "canplay", "timeupdate", "seeked", "playing"]) {
      media.addEventListener(type, step, { signal: pending.signal });
    }
  }

  /** Stops holding the HLS playhead behind live: done, or the viewer or a new load moves it. */
  #cancelResume(): void {
    this.#resumeBehind?.abort();
    this.#resumeBehind = null;
  }

  /**
   * Loads the live stream over HLS and, when `start`, plays it as soon as it can; `behind` seconds
   * behind live when the viewer went back from WebRTC.
   */
  #playHls(playbackUrl: string, start: boolean, behind = 0): void {
    const media = this.#media;
    if (!media) return;
    this.#startWhenReady?.abort();
    this.#startWhenReady = null;
    this.#cancelResume();
    this.#store?.dismissError();
    this.#closeWebRtc();
    this.#setTransport("hls");
    // Through null first: the media element ignores a source equal to the one it has, and a
    // reconnect must load the same playlist afresh.
    if (media.source) media.source = null;
    // A low-latency session (LL-HLS) plays near the live edge and catches up after a stall, also
    // when it falls back from WebRTC or seeks back from it. The metadata that led here was just
    // presented, so it is the session being loaded.
    media.source = { ...liveHlsSource(playbackUrl, this.#metadata?.liveLatency ?? null), type: HLS_MIME_TYPE };
    if (behind > 0) this.#resumeBehindLive(behind);
    if (!start) return;
    // Not play() right away: setting the source restarts the media element, which would reject it.
    // Nor on `canplay`: a stream opened in its first seconds starts at the window's first segment,
    // whose media can begin just after the start position. Nothing is playable there, so `canplay`
    // never comes; once playing, hls.js steps over that gap. A DVR window keeps that segment listed.
    const ready = new AbortController();
    this.#startWhenReady = ready;
    media.addEventListener(
      "loadedmetadata",
      () => {
        ready.abort();
        media.play().catch((error: unknown) => {
          // The browser's autoplay policy: the viewer starts it with the play button instead.
          console.warn("vidcastx-player: could not start the live stream", error);
        });
      },
      { signal: ready.signal },
    );
  }

  #stopLiveMedia(): void {
    this.#startWhenReady?.abort();
    this.#startWhenReady = null;
    this.#cancelResume();
    this.#closeWebRtc();
    this.#setTransport(null);
    const media = this.#media;
    if (media?.source) media.source = null;
  }

  /** Asks the API again in `delay` ms (nothing when null); a `reconnect` reloads a live stream. */
  #scheduleLive(delay: number | null, reconnect: boolean): void {
    this.#clearLiveTimer();
    if (delay === null) return;
    this.#liveTimer = setTimeout(() => {
      this.#liveTimer = null;
      this.#refreshLive(reconnect).catch((error: unknown) => {
        console.error("vidcastx-player: could not refresh the live stream", error);
        this.#scheduleLive(reconnectDelay(this.#reconnects), reconnect);
      });
    }, delay);
  }

  #clearLiveTimer(): void {
    if (this.#liveTimer === null) return;
    clearTimeout(this.#liveTimer);
    this.#liveTimer = null;
  }

  async #refreshLive(reconnect: boolean): Promise<void> {
    const endpoints = this.#endpoints;
    const loading = this.#loading;
    if (!endpoints || !loading || !this.#isLive()) return;
    const result = await this.#requestMetadata(endpoints.metadata, loading.signal);
    if (result.kind === "aborted" || loading.signal.aborted || this.#loading !== loading) return;

    if (result.kind === "failed") {
      if (result.failure === "unavailable") {
        // The API is out of reach for a moment: keep what is on screen and ask again.
        const view = this.#liveView;
        const delay = view ? livePollDelay(view) : null;
        this.#scheduleLive(reconnect ? reconnectDelay(this.#reconnects) : delay, reconnect);
        return;
      }
      // Deleted, or the token expired: nothing more to play.
      this.#stopLive();
      this.#fail(result.failure);
      return;
    }
    if (!result.metadata.live) {
      // The playback ID is not a live stream any more: load it from scratch.
      this.#queueLoad();
      return;
    }
    this.#present(result.metadata);
    this.#applyLive(liveView(result.metadata), reconnect);
  }

  /**
   * Playback of the live stream failed (hls.js gave up on a playlist or segment, or the browser's
   * own HLS did): show that it reconnects, and load the stream again after a growing wait. Gives up
   * after a run of attempts that never led to playback.
   */
  #reconnectLive(): void {
    this.#store?.dismissError();
    if (this.#reconnects >= MAX_RECONNECT_ATTEMPTS) {
      console.error("vidcastx-player: the live stream could not be played", this.#media?.error);
      this.#stopLive();
      this.#report("playback", { title: "The live stream could not be played" });
      return;
    }
    const delay = reconnectDelay(this.#reconnects);
    this.#reconnects += 1;
    this.#setLiveState("reconnecting");
    this.#scheduleLive(delay, true);
  }

  /** The ended stream's recording is ready: play it as a video. The stream's screen stays if it cannot load. */
  async #switchToRecording(recording: LiveRecording): Promise<void> {
    const loading = this.#loading;
    const { apiUrl } = this;
    if (!loading || !apiUrl) return;
    // A signed recording has its own token (the API hands it to holders of a valid stream token).
    const endpoints = playbackEndpoints(apiUrl, recording.playbackId, recording.token);
    const result = await this.#requestMetadata(endpoints.metadata, loading.signal);
    if (result.kind === "aborted" || loading.signal.aborted || this.#loading !== loading) return;
    if (result.kind === "failed" || result.metadata.live || !result.metadata.playbackUrl) {
      console.warn(`vidcastx-player: the recording ${recording.playbackId} could not be loaded`, result);
      return;
    }
    this.#clearLiveTimer();
    this.#liveView = null;
    this.#endpoints = endpoints;
    this.#show(result.metadata, endpoints.views);
    // The recording is another playback ID: a reload of the element loads the stream again.
    this.#loadedSource = null;
    this.#setLiveState("recording");
  }

  /** Stops following the live stream: no more polls or reconnects, no stream, no screen. */
  #stopLive(): void {
    this.#clearLiveTimer();
    this.#stopLiveMedia();
    this.#liveView = null;
    this.#setLiveState(null);
  }

  /**
   * Shows the DVR bar over the stream's seekable window while a stream with DVR plays (live or
   * reconnecting), with the controls; hides it otherwise.
   */
  #syncDvr(): void {
    const dvr = this.#dvr;
    const media = this.#media;
    const store = this.#store;
    if (!dvr || !media) return;
    const onAir = this.#liveState === "live" || this.#liveState === "reconnecting";
    if (onAir && this.#whep) {
      // WebRTC has no past: the bar shows the window with the viewer at live, to go back from there.
      dvr.update(webrtcDvrBar(this.#metadata?.dvrWindowSeconds ?? 0));
      return;
    }
    const playing = onAir && Boolean(media.source);
    const range = playing && store ? seekWindow(seekableRanges(store)) : null;
    const edge = store ? liveEdgeStart(store) : Number.NaN;
    dvr.update(dvrBar(this.#metadata?.dvrWindowSeconds ?? 0, range, media.currentTime, edge), edge);
  }

  /** Moves to `state`: the attribute, the screen and the `livestatechange` event. */
  #setLiveState(state: PlayerLiveState | null): void {
    const screen = this.#liveScreen;
    if (screen) {
      const shown = state === null || state === "live" || state === "recording" ? null : state;
      screen.hidden = shown === null;
      screen.toggleAttribute("data-over", shown === "reconnecting");
      // Left alone while it says the same: a poll repeats the state, and the screen is announced.
      if (screen.dataset.state !== (shown ?? "")) {
        screen.dataset.state = shown ?? "";
        if (shown) renderScreen(screen, { icon: LIVE_ICONS[shown], message: LIVE_MESSAGES[shown] });
        else screen.replaceChildren();
      }
    }
    this.#syncDvr();
    if (this.#liveState === state) return;
    this.#liveState = state;
    if (state === null) {
      delete this.dataset.liveState;
      return;
    }
    this.dataset.liveState = state;
    this.dispatchEvent(new VidcastxLiveStateEvent(state));
  }

  /** Forgets the current video: its tracks, chapters, source and per-video state. */
  #clearVideo(): void {
    this.#watchMeter?.flush();
    this.#watchMeter = null;
    for (const track of this.#tracks) track.remove();
    this.#tracks = [];
    this.#metadata = null;
    this.#chapters = [];
    this.#chapterIndex = -1;
    this.#reportView = null;
    this.#budget = new RecoveryBudget();
    this.#loadedSource = null;
    this.#pendingStart = null;
    this.#milestones = new Set();
    this.#stoppedAtEnd = false;
    this.#captionsApplied = false;
    this.#renditionHeight = 0;
    this.#endpoints = null;
    this.#reconnects = 0;
    this.#viewerWasPlaying = false;
    this.#stayOnHls = false;
    this.#stopLive();
    this.#parts?.menu.close();
    this.#syncMenu();
    if (this.#media?.source) this.#media.source = null;
    this.#hideMessage();
    this.#hideEndScreen();
    this.#ctaDismissed = new Set();
    this.#showOverlay(null);
    this.#resumeAnswered = false;
    this.#syncResumePrompt();
  }

  /** `data-controls-hidden` on the element while the controls are off the picture. */
  #mirrorControls(container: HTMLElement, signal: AbortSignal): void {
    const controls = container.querySelector<HTMLElement>("media-controls");
    if (!controls) return;
    const observer = new MutationObserver(() => {
      this.toggleAttribute("data-controls-hidden", controls.dataset.visible === undefined);
    });
    observer.observe(controls, { attributeFilter: ["data-visible"] });
    signal.addEventListener("abort", () => {
      observer.disconnect();
    });
  }

  // ─── Menu ───────────────────────────────────────────────────────────

  /** The settings, the chapters and the chapter's name in the bar, as they are now. */
  #syncMenu(): void {
    const parts = this.#parts;
    const store = this.#store;
    if (!parts || !store) return;
    const state = settingsState(store);
    // A live stream plays at the speed it arrives.
    const settings = settingsFor(this.#isLive() ? { ...state, playbackRate: null } : state);
    const action = this.getAttribute("menu-action");
    const links = (this.getAttribute("menu-links") ?? "").split("\n").filter(Boolean);
    parts.settingsButton.hidden = settings.length === 0 && action === null && links.length === 0;
    const chapter = this.#chapters[this.#chapterIndex];
    if (parts.chapter) {
      parts.chapter.row.hidden = !chapter;
      if (chapter && parts.chapter.name.textContent !== chapter.text) {
        parts.chapter.name.textContent = chapter.text;
        parts.chapter.button.setAttribute("aria-label", `Chapters: ${chapter.text}`);
      }
    }
    parts.menu.update({ settings, chapters: this.#chapters, chapter: this.#chapterIndex, links, action });
  }

  /** The chapters open over the chapter's name, inside the player. */
  #openChapters(parts: SkinParts, trigger: HTMLButtonElement): void {
    const container = parts.container.getBoundingClientRect();
    const left = trigger.getBoundingClientRect().left - container.left;
    const room = container.width - 316;
    parts.menu.style.setProperty("--menu-left", `${String(Math.max(16, Math.min(left, room)))}px`);
    parts.menu.toggle("chapters", trigger);
  }

  #onMenuChoice(choice: MenuChoice): void {
    if (choice.kind === "chapter") {
      this.seekTo(choice.startTime);
      return;
    }
    if (choice.kind === "action") {
      this.dispatchEvent(new VidcastxMenuActionEvent(choice.label));
      return;
    }
    const store = this.#store;
    if (!store) return;
    const { key, value } = choice;
    if (key === "captions") storeAction(store, "selectSubtitlesTrack", value === OFF ? null : value);
    else if (key === "audio") storeAction(store, "selectAudioTrack", value);
    else if (key === "quality") storeAction(store, "selectVideoRendition", value === AUTO ? AUTO : value);
    else storeAction(store, "setPlaybackRate", Number(value));
  }

  // ─── Picture in picture ─────────────────────────────────────────────

  #syncPictureInPicture(): void {
    const screen = this.#pipScreen;
    const store = this.#store;
    if (!screen || !store) return;
    const shown = isPictureInPicture(store);
    if (screen.hidden === !shown) return;
    screen.hidden = !shown;
    if (!shown) {
      screen.replaceChildren();
      return;
    }
    renderScreen(screen, {
      icon: "pip",
      message: { title: "Playing in picture in picture" },
      action: {
        label: "Bring it back",
        run: () => {
          storeAction(store, "exitPictureInPicture");
        },
      },
    });
  }

  // ─── Resume prompt ──────────────────────────────────────────────────

  /** Offers to continue at `resume-time`, until the viewer answers or starts the video. */
  #syncResumePrompt(): void {
    const prompt = this.#resumePrompt;
    if (!prompt) return;
    const time = parseStartTime(this.getAttribute("resume-time"));
    const shown = !this.#resumeAnswered && this.#metadata !== null && !this.#isLive() && time !== null && time > 0;
    prompt.hidden = !shown;
    if (!shown) {
      prompt.replaceChildren();
      return;
    }
    const answer = (resume: boolean) => {
      this.#resumeAnswered = true;
      this.#syncResumePrompt();
      this.dispatchEvent(new VidcastxResumeChoiceEvent(resume, time));
      if (resume) this.seekTo(time);
    };
    const close = button(
      "icon-button",
      "",
      () => {
        answer(false);
      },
      "close",
    );
    close.setAttribute("aria-label", "Start from the beginning");
    const actions = textElement("div", "card-actions", "");
    const resume = button("button", "Resume", () => {
      answer(true);
    });
    actions.append(resume, close);
    prompt.replaceChildren(textElement("span", "resume-words", `You stopped at ${formatTimestamp(time)}`), actions);
  }

  // ─── End screen ─────────────────────────────────────────────────────

  #showEndScreen(): void {
    const screen = endScreen({
      live: this.#isLive(),
      loop: this.loop,
      enabled: this.hasAttribute("end-screen"),
      nextPlaybackId: this.getAttribute("next-playback-id"),
      nextTitle: this.getAttribute("next-title"),
    });
    const container = this.#endScreen;
    const cta = this.#isLive() || this.loop ? null : endCallToAction(this.#metadata?.callsToAction ?? []);
    if ((!screen && !cta) || !container) return;
    this.#showOverlay(null);
    const actions = textElement("div", "end-actions", "");
    actions.append(...this.#endScreenButtons(screen ?? { next: null }));
    container.replaceChildren(...(cta ? [this.#callToActionBlock(cta)] : []), actions);
    container.hidden = false;
    this.#colorCallToAction(container);
  }

  // ─── Calls to action ────────────────────────────────────────────────

  /** A call to action's message and its link button; the click opens the link and fires `calltoaction`. */
  #callToActionBlock(cta: CallToAction): HTMLElement {
    const block = document.createElement("div");
    block.className = "vidcastx-cta-body";
    if (cta.text.trim() !== "") {
      const text = document.createElement("p");
      text.textContent = cta.text;
      block.append(text);
    }
    const link = document.createElement("a");
    link.className = "vidcastx-cta-link";
    link.href = cta.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = cta.buttonLabel;
    link.addEventListener("click", () => {
      this.dispatchEvent(new VidcastxCallToActionEvent(cta.id, cta.placement, cta.url));
    });
    block.append(link);
    return block;
  }

  /** Black or white on the button, whichever reads better on the colour the page gave it. */
  #colorCallToAction(container: HTMLElement): void {
    const link = container.querySelector<HTMLAnchorElement>(".vidcastx-cta-link");
    if (!link) return;
    const color = textOn(getComputedStyle(link).backgroundColor);
    if (color) link.style.setProperty("--on-button", color);
  }

  /** Shows the overlay due at the playhead, unless the viewer closed it or the end screen is up. */
  #syncCallToAction(time: number): void {
    const ctas = this.#metadata?.callsToAction ?? [];
    if (ctas.length === 0 && this.#ctaShown === null) return;
    const due = overlayAt(ctas, time);
    const endShown = this.#endScreen ? !this.#endScreen.hidden : false;
    this.#showOverlay(due && !endShown && !this.#ctaDismissed.has(due.id) ? due : null);
  }

  #showOverlay(cta: CallToAction | null): void {
    const container = this.#ctaOverlay;
    if (!container || (cta?.id ?? null) === this.#ctaShown) return;
    this.#ctaShown = cta?.id ?? null;
    if (!cta) {
      container.hidden = true;
      container.replaceChildren();
      return;
    }
    const close = button(
      "icon-button vidcastx-cta-close",
      "",
      () => {
        this.#ctaDismissed.add(cta.id);
        this.#showOverlay(null);
      },
      "close",
    );
    close.setAttribute("aria-label", "Close");
    const actions = textElement("div", "card-actions", "");
    actions.append(close);
    const block = this.#callToActionBlock(cta);
    container.replaceChildren(block, actions);
    container.hidden = false;
    this.#colorCallToAction(container);
  }

  #endScreenButtons(screen: EndScreen): HTMLButtonElement[] {
    const replay = button(
      "end-button vidcastx-end-replay",
      "Replay",
      () => {
        this.seekTo(0);
      },
      "replay",
    );
    const next = screen.next;
    if (!next) return [replay];

    const up = button(
      "end-button end-next vidcastx-end-next",
      "",
      () => {
        this.#playNext(next.playbackId);
      },
      "play-outline",
    );
    const words = textElement("span", "end-next-words", "");
    words.append(textElement("span", "end-next-label", "Up next"), textElement("strong", "end-next-title", next.title));
    up.append(words);
    return [replay, up];
  }

  /** Loads the next video and plays it, unless a `next` listener handles it (`preventDefault()`). */
  #playNext(playbackId: string): void {
    if (!this.dispatchEvent(new VidcastxNextEvent(playbackId))) return;
    this.#hideEndScreen();
    this.#playWhenLoaded = true;
    const nextToken = this.getAttribute("next-token");
    this.removeAttribute("next-playback-id");
    this.removeAttribute("next-title");
    this.removeAttribute("next-token");
    if (nextToken) this.setAttribute("token", nextToken);
    else this.removeAttribute("token");
    this.removeAttribute("start-time");
    this.setAttribute("playback-id", playbackId);
  }

  #playNextIfPicked(media: HlsJsVideoElement): void {
    if (!this.#playWhenLoaded) return;
    this.#playWhenLoaded = false;
    media.play().catch((error: unknown) => {
      console.warn("[vidcastx-player] could not start the next video", error);
    });
  }

  #hideEndScreen(): void {
    if (!this.#endScreen || this.#endScreen.hidden) return;
    this.#endScreen.hidden = true;
    this.#endScreen.replaceChildren();
  }

  // ─── Media events ───────────────────────────────────────────────────

  #onPlay(): void {
    this.#hideEndScreen();
    this.#resumeAnswered = true;
    this.#syncResumePrompt();
    this.#viewerWasPlaying = true;
    void this.#reportView?.();
    this.dispatchEvent(new Event("play"));
  }

  #onTimeUpdate(): void {
    const media = this.#media;
    if (!media) return;
    this.#budget.progressed(media.currentTime);
    this.dispatchEvent(new VidcastxTimeUpdateEvent(media.currentTime, media.duration));
    this.#checkEndTime(media);
    if (!this.#isLive()) this.#syncCallToAction(media.currentTime);
    if (!this.#isLive()) {
      for (const percent of crossedMilestones(this.#milestones, media.currentTime, media.duration)) {
        this.dispatchEvent(new VidcastxProgressEvent(percent, media.currentTime));
      }
    }

    const index = chapterIndexAt(this.#chapters, media.currentTime);
    if (index === this.#chapterIndex) return;
    this.#chapterIndex = index;
    this.#syncMenu();
    this.dispatchEvent(new VidcastxChapterChangeEvent(chapterOf(this.#chapters, index)));
  }

  /** Parks the playhead at `start-time` once the stream knows its duration. */
  #applyStartTime(): void {
    const media = this.#media;
    if (!media || this.#isLive() || this.#pendingStart === null || media.readyState < HTMLMediaElement.HAVE_METADATA)
      return;
    media.currentTime = this.#pendingStart;
    this.#pendingStart = null;
  }

  /**
   * A fatal playback error: network blips are retried a few times, a decoder
   * hiccup is recovered once and a source that will not load is loaded again
   * (hls.js only); anything else is shown.
   */
  #onMediaError(): void {
    const media = this.#media;
    if (!media) return;
    if (this.#isLive()) {
      this.#reconnectLive();
      return;
    }
    // A live stream that was given up on: a late error of the old stream says nothing new.
    if (this.#kind === "live") return;
    const engine = media.engine;
    const action = fatalErrorAction(hlsErrorType(media.error), this.#budget.attempts, {
      status: hlsErrorStatus(media.error),
      manifest: !hlsManifestFailed(media.error),
    });
    if (engine && action === "retry-load") {
      this.#budget.recovered("network", media.currentTime);
      this.#store?.dismissError();
      engine.startLoad();
      return;
    }
    if (engine && action === "recover-media") {
      this.#budget.recovered("media", media.currentTime);
      this.#store?.dismissError();
      engine.recoverMediaError();
      return;
    }
    if (action === "reload-source" && this.#loadedSource !== null) {
      // The master playlist did not load, or its presigned segment URLs expired (or kept failing):
      // ask the API for fresh ones and pick up at the same time.
      this.#budget.recovered("reload", media.currentTime);
      this.#store?.dismissError();
      this.#resume = {
        source: this.#loadedSource,
        time: this.#playhead(media),
        playing: this.#viewerWasPlaying,
        budget: this.#budget,
        reportView: this.#reportView,
      };
      this.#queueLoad();
      return;
    }
    console.error("vidcastx-player: the video could not be played", media.error);
    this.#report("playback", { title: "The video could not be played" });
  }

  // ─── Options ────────────────────────────────────────────────────────

  #syncOption(name: (typeof OPTION_ATTRIBUTES)[number]): void {
    switch (name) {
      case "default-captions": {
        this.#captionsApplied = false;
        this.#applyCaptions();
        break;
      }
      case "accent-color": {
        this.#syncAccentColor();
        break;
      }
      case "no-controls": {
        this.#syncControls();
        break;
      }
      case "end-time": {
        this.#stoppedAtEnd = false;
        break;
      }
      case "preload": {
        if (this.#media && this.#kind === "video") this.#syncPreload(this.#media);
        break;
      }
      case "max-resolution": {
        // Read when the video loads: the cap is part of the source.
        break;
      }
      case "playback-rate": {
        this.#applyPlaybackRate();
        break;
      }
      case "menu-action":
      case "menu-links": {
        this.#syncMenu();
        break;
      }
      case "resume-time": {
        // Handled with its own reset in `attributeChangedCallback`.
        break;
      }
      case "no-title": {
        this.#syncTitle();
        break;
      }
    }
  }

  /** The view beacon for a video or stream, unless tracking is off. */
  #viewBeacon(viewsUrl: string): (() => Promise<boolean>) | null {
    if (this.hasAttribute("disable-tracking")) return null;
    const anonymous = this.hasAttribute("disable-viewer-id");
    return createViewBeacon({
      url: viewsUrl,
      viewerId: () => (anonymous ? pageViewerId() : browserViewerId()),
      referrer: document.referrer,
    });
  }

  /** The watch-time meter for a video, unless tracking is off. */
  #meter(viewsUrl: string): WatchMeter | null {
    if (this.hasAttribute("disable-tracking")) return null;
    const anonymous = this.hasAttribute("disable-viewer-id");
    return createWatchMeter({
      url: watchUrl(viewsUrl),
      viewerId: () => (anonymous ? pageViewerId() : browserViewerId()),
      referrer: document.referrer,
    });
  }

  #syncPreload(media: HlsJsVideoElement): void {
    const preload = parsePreload(this.getAttribute("preload"));
    if (preload) media.setAttribute("preload", preload);
    else media.removeAttribute("preload");
  }

  #syncAccentColor(): void {
    const color = parseAccentColor(this.accentColor);
    if (color) this.style.setProperty("--media-accent-color", color);
    else this.style.removeProperty("--media-accent-color");
  }

  /** Takes the controls off the picture, or puts them back, for `no-controls`. */
  #syncControls(): void {
    if (this.hasAttribute("no-controls")) this.#parts?.menu.close();
    this.#parts?.container.toggleAttribute("data-no-controls", this.hasAttribute("no-controls"));
  }

  #syncTitle(): void {
    this.#skin?.toggleAttribute("no-title", this.hasAttribute("no-title"));
  }

  #applyPlaybackRate(): void {
    const media = this.#media;
    const rate = parsePlaybackRate(this.getAttribute("playback-rate"));
    if (!media || rate === null || this.#isLive()) return;
    media.defaultPlaybackRate = rate;
    media.playbackRate = rate;
  }

  /** Turns on the caption track `default-captions` asks for, once per video (the viewer can change it after). */
  #applyCaptions(): void {
    // Chrome turns on a second track if one shows before its own queued selection has run: go after it.
    setTimeout(() => {
      this.#showPreferredCaptions();
    });
  }

  #showPreferredCaptions(): void {
    const media = this.#media;
    const tracks = media ? nativeVideo(media)?.textTracks : undefined;
    if (!tracks || this.#captionsApplied) return;
    const preference: CaptionsPreference = parseCaptionsPreference(this.defaultCaptions);
    const list = Array.from({ length: tracks.length }, (_, index) => tracks[index]).filter(
      (track): track is TextTrack => track !== undefined,
    );
    const index = pickCaptionTrack(list, preference);
    if (index === null) return;
    // A language the stream has not announced yet may still arrive: wait for the next track.
    if (index === -1 && preference.kind === "language") return;
    for (const [position, track] of list.entries()) {
      if (track.kind === "subtitles" || track.kind === "captions")
        track.mode = position === index ? "showing" : "disabled";
    }
    this.#captionsApplied = true;
  }

  /** Pauses once at `end-time`. */
  #checkEndTime(media: HlsJsVideoElement): void {
    if (this.#stoppedAtEnd || this.#isLive()) return;
    if (!reachedEnd(media.currentTime, parseStartTime(this.endTime))) return;
    this.#stoppedAtEnd = true;
    media.pause();
  }

  #syncSoundOnly(media: HlsJsVideoElement): void {
    this.#skin?.toggleAttribute("data-sound-only", nativeVideo(media)?.videoWidth === 0);
  }

  #onResize(media: HlsJsVideoElement): void {
    const video = nativeVideo(media);
    const width = video?.videoWidth ?? 0;
    const height = video?.videoHeight ?? 0;
    if (height === 0 || height === this.#renditionHeight) return;
    this.#renditionHeight = height;
    this.dispatchEvent(new VidcastxQualityChangeEvent(width, height));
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

  /**
   * The screen and the `error` event of one failure. `detail` is what the event says when that is
   * more than the screen's own words.
   */
  #report(code: PlayerErrorCode, message: PlayerMessage, detail = messageText(message)): void {
    const screen = this.#message;
    if (screen) {
      const icon = code === "invalid-attributes" || code === "playback" ? "alert" : FAILURE_ICONS[code];
      const action = RETRYABLE.has(code)
        ? {
            label: "Try again",
            icon: "retry" as const,
            run: () => {
              this.#store?.dismissError();
              this.reload();
            },
          }
        : undefined;
      renderScreen(screen, { icon, message, ...(action ? { action } : {}) });
      // The last frame stays behind a failure that came while playing.
      screen.toggleAttribute("data-over", code === "playback");
      screen.hidden = false;
    }
    this.dispatchEvent(new VidcastxErrorEvent(code, detail));
  }

  #hideMessage(): void {
    if (!this.#message) return;
    this.#message.hidden = true;
    this.#message.replaceChildren();
  }

  /** Sets an attribute, or removes it for anything but a string (frameworks may assign `undefined`). */
  #setOrRemove(name: string, value: string | null, element: Element | null = this): void {
    if (!element) return;
    if (typeof value === "string") element.setAttribute(name, value);
    else element.removeAttribute(name);
  }
}

function isOptionAttribute(name: string): name is (typeof OPTION_ATTRIBUTES)[number] {
  return OPTION_ATTRIBUTES.some((option) => option === name);
}

function isMediaFlag(name: string): name is (typeof MEDIA_FLAGS)[number] {
  return MEDIA_FLAGS.some((flag) => flag === name);
}

declare global {
  interface HTMLElementTagNameMap {
    "vidcastx-player": VidcastxPlayerElement;
  }
}
