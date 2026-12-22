import "@videojs/html/ui/buffering-indicator";
import "@videojs/html/ui/captions-button";
import "@videojs/html/ui/container";
import "@videojs/html/ui/controls";
import "@videojs/html/ui/fullscreen-button";
import "@videojs/html/ui/gesture";
import "@videojs/html/ui/hotkey";
import "@videojs/html/ui/live-button";
import "@videojs/html/ui/mute-button";
import "@videojs/html/ui/pip-button";
import "@videojs/html/ui/play-button";
import "@videojs/html/ui/poster";
import "@videojs/html/ui/seek-button";
import "@videojs/html/ui/slider-buffer";
import "@videojs/html/ui/slider-fill";
import "@videojs/html/ui/slider-preview";
import "@videojs/html/ui/slider-thumb";
import "@videojs/html/ui/slider-thumbnail";
import "@videojs/html/ui/slider-track";
import "@videojs/html/ui/slider-value";
import "@videojs/html/ui/status-announcer";
import "@videojs/html/ui/time";
import "@videojs/html/ui/time-slider";
import "@videojs/html/ui/time-slider-chapter-title";
import "@videojs/html/ui/time-slider-chapters";
import "@videojs/html/ui/title";
import "@videojs/html/ui/volume-popover";
import "@videojs/html/ui/volume-slider";

import { iconMarkup } from "./icons";
import { VidcastxMenuElement } from "./menu";
import { adoptStyles, SKIN_CSS } from "./styles";

/** From here the bar holds every button and menus are popups. */
const WIDE_FROM = 512;
/** Under this, only settings and full screen are left beside the transport. */
const SMALL_UNDER = 360;

/** Pointer and click events stay where they are, so they never toggle playback underneath. */
const CONTAINED_EVENTS = ["pointerdown", "pointerup", "click", "dblclick"] as const;

export type Layout = "wide" | "compact" | "small";

const TIMELINE = `
<media-time-slider class="timeline" label="Seek">
  <media-time-slider-chapters>
    <template>
      <div class="segment">
        <media-slider-track><media-slider-buffer></media-slider-buffer><media-slider-fill></media-slider-fill></media-slider-track>
      </div>
    </template>
  </media-time-slider-chapters>
  <media-slider-thumb></media-slider-thumb>
  <media-slider-preview>
    <media-slider-thumbnail></media-slider-thumbnail>
    <div class="preview-words">
      <media-time-slider-chapter-title></media-time-slider-chapter-title>
      <media-slider-value type="pointer"></media-slider-value>
    </div>
  </media-slider-preview>
</media-time-slider>`;

const POSITION = `
<div class="time">
  <span><media-time type="current"></media-time> / <media-time type="duration"></media-time></span>
  <span class="chapter" hidden>
    <span aria-hidden="true">·</span>
    <button type="button" class="chapter-button" aria-haspopup="menu" aria-expanded="false">
      <span class="chapter-name"></span>${iconMarkup("chevron-right")}
    </button>
  </span>
</div>`;

const LIVE_BUTTON = `<media-live-button class="live"><span class="dot"></span>Live</media-live-button>`;

const playIcons = `${iconMarkup("play")}${iconMarkup("pause")}`;

/** The player's hotkeys (the README's list) and what a tap on the picture does. */
const INPUTS = `
<media-gesture type="tap" action="togglePaused" pointer="mouse"></media-gesture>
<media-gesture type="tap" action="toggleControls" pointer="touch"></media-gesture>
<media-gesture type="doubletap" action="seekStep" value="-10" region="left" pointer="touch"></media-gesture>
<media-gesture type="doubletap" action="toggleFullscreen" region="center"></media-gesture>
<media-gesture type="doubletap" action="seekStep" value="10" region="right" pointer="touch"></media-gesture>
<media-hotkey keys="Space" action="togglePaused"></media-hotkey>
<media-hotkey keys="k" action="togglePaused"></media-hotkey>
<media-hotkey keys="m" action="toggleMuted"></media-hotkey>
<media-hotkey keys="ArrowRight" action="seekStep" value="10"></media-hotkey>
<media-hotkey keys="ArrowLeft" action="seekStep" value="-10"></media-hotkey>
<media-hotkey keys="l" action="seekStep" value="10"></media-hotkey>
<media-hotkey keys="j" action="seekStep" value="-10"></media-hotkey>
<media-hotkey keys="ArrowUp" action="volumeStep" value="0.05"></media-hotkey>
<media-hotkey keys="ArrowDown" action="volumeStep" value="-0.05"></media-hotkey>
<media-hotkey keys="0-9" action="seekToPercent"></media-hotkey>
<media-hotkey keys="Home" action="seekToPercent" value="0"></media-hotkey>
<media-hotkey keys="End" action="seekToPercent" value="100"></media-hotkey>
<media-hotkey keys="&gt;" action="speedUp"></media-hotkey>
<media-hotkey keys="&lt;" action="speedDown"></media-hotkey>
<media-hotkey keys="f" action="toggleFullscreen"></media-hotkey>
<media-hotkey keys="c" action="toggleSubtitles"></media-hotkey>
<media-hotkey keys="i" action="togglePictureInPicture"></media-hotkey>
<media-status-announcer></media-status-announcer>`;

function template(live: boolean): string {
  return `
<media-container>
  <slot></slot>
  <media-poster><img alt="" decoding="async"></media-poster>
  <media-buffering-indicator><span class="spinner chip">${iconMarkup("spinner")}</span></media-buffering-indicator>
  <media-controls>
    <div class="shade shade-top"></div>
    <div class="shade shade-bottom"></div>
    <div class="title-bar"><media-title></media-title></div>
    <div class="middle">
      ${live ? "" : `<media-seek-button class="skip chip" seconds="-10">${iconMarkup("back")}</media-seek-button>`}
      <media-play-button class="big-play chip">${playIcons}</media-play-button>
      ${live ? "" : `<media-seek-button class="skip chip" seconds="10">${iconMarkup("forward")}</media-seek-button>`}
    </div>
    <div class="bar">
      <div class="timeline-row">${live ? '<slot name="dvr"></slot>' : TIMELINE}</div>
      <div class="buttons">
        <div class="left">
          <media-play-button class="control">${playIcons}</media-play-button>
          <media-mute-button class="control" commandfor="volume">${iconMarkup("volume")}${iconMarkup("volume-low")}${iconMarkup("volume-off")}</media-mute-button>
          <media-volume-popover id="volume" open-on-hover delay="200" close-delay="100" side="top">
            <media-volume-slider orientation="vertical" thumb-alignment="edge" label="Volume">
              <media-slider-track><media-slider-fill></media-slider-fill></media-slider-track>
              <media-slider-thumb></media-slider-thumb>
            </media-volume-slider>
          </media-volume-popover>
          ${live ? LIVE_BUTTON : POSITION}
        </div>
        <div class="right">
          <div class="tools">
            <media-captions-button class="control"><span>CC</span></media-captions-button>
            <button type="button" class="control settings" aria-label="Settings" aria-haspopup="menu" aria-expanded="false" hidden>${iconMarkup("settings")}</button>
            <media-pip-button class="control">${iconMarkup("pip")}</media-pip-button>
          </div>
          <media-fullscreen-button class="control">${iconMarkup("fullscreen")}${iconMarkup("fullscreen-exit")}</media-fullscreen-button>
        </div>
      </div>
    </div>
  </media-controls>
  <div class="menu-shield" hidden></div>
  <vidcastx-menu></vidcastx-menu>
  ${INPUTS}
</media-container>`;
}

function part<T extends Element>(root: ShadowRoot, selector: string, type: new () => T): T {
  const element = root.querySelector(selector);
  if (!(element instanceof type)) throw new TypeError(`the player has no ${selector}`);
  return element;
}

function contain(element: HTMLElement): void {
  for (const type of CONTAINED_EVENTS) {
    element.addEventListener(type, (event) => {
      event.stopPropagation();
    });
  }
}

/** The buttons of the skin the player element drives. */
export interface SkinParts {
  container: HTMLElement;
  menu: VidcastxMenuElement;
  shield: HTMLElement;
  settingsButton: HTMLButtonElement;
  /** The chapter's name in the bar, and the button that opens the chapters; null for a live stream. */
  chapter: { row: HTMLElement; button: HTMLButtonElement; name: HTMLElement } | null;
}

/**
 * Everything `<vidcastx-player>` draws over its video, in a shadow root: Video.js's controls,
 * sliders, gestures and hotkeys in the player's own layout, its menu, and the screens the player
 * adds. Its size picks the layout (`data-layout` on the container).
 */
export class VidcastxSkinElement extends HTMLElement {
  static readonly tagName = "vidcastx-skin";

  #parts: SkinParts | null = null;
  #resize: ResizeObserver | null = null;

  /** Builds the skin once, for a video or for a live stream. */
  setup(live: boolean): SkinParts {
    if (this.#parts) return this.#parts;
    const root = this.attachShadow({ mode: "open" });
    adoptStyles(root, SKIN_CSS);
    const holder = document.createElement("template");
    holder.innerHTML = template(live);
    root.append(holder.content);
    customElements.upgrade(root);

    const container = part(root, "media-container", HTMLElement);
    const menu = part(root, "vidcastx-menu", VidcastxMenuElement);
    const shield = part(root, ".menu-shield", HTMLDivElement);
    contain(menu);
    contain(shield);
    shield.addEventListener("click", () => {
      menu.close();
    });

    const settingsButton = part(root, ".settings", HTMLButtonElement);
    const chapter = live
      ? null
      : {
          row: part(root, ".chapter", HTMLSpanElement),
          button: part(root, ".chapter-button", HTMLButtonElement),
          name: part(root, ".chapter-name", HTMLSpanElement),
        };
    this.#parts = { container, menu, shield, settingsButton, chapter };
    return this.#parts;
  }

  /** Adds a screen or card of the player over the video (inside the full screen element). */
  layer(element: HTMLElement): void {
    contain(element);
    this.#parts?.container.append(element);
  }

  connectedCallback(): void {
    this.#resize = new ResizeObserver(() => {
      this.#layOut();
    });
    this.#resize.observe(this);
    const liveButton = this.shadowRoot?.querySelector(".live");
    if (liveButton) this.#resize.observe(liveButton);
    this.#layOut();
  }

  disconnectedCallback(): void {
    this.#resize?.disconnect();
    this.#resize = null;
  }

  #layOut(): void {
    const container = this.#parts?.container;
    if (!container) return;
    const width = this.clientWidth;
    const layout: Layout = width >= WIDE_FROM || width === 0 ? "wide" : width < SMALL_UNDER ? "small" : "compact";
    if (container.dataset.layout !== layout) {
      this.#parts?.menu.close();
      container.dataset.layout = layout;
    }
    this.#placeBehindLive(container);
  }

  /** A live stream's "-1:05" stands after its Live button, inside the DVR bar's own box. */
  #placeBehindLive(container: HTMLElement): void {
    const button = this.shadowRoot?.querySelector(".live");
    const row = this.shadowRoot?.querySelector(".timeline-row");
    if (!button || !row || button.getClientRects().length === 0) return;
    const start = row.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(row).paddingLeft);
    const left = button.getBoundingClientRect().right - start + 4;
    container.style.setProperty("--vidcastx-dvr-label-left", `${String(left)}px`);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "vidcastx-skin": VidcastxSkinElement;
  }
}
