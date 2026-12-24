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
import { layoutFor } from "../core/layout";
import { VidcastxMenuElement } from "./menu";
import { skinMarkup } from "./skin-markup";
import { adoptStyles, SKIN_CSS } from "./styles";

/** Pointer and click events stay where they are, so they never toggle playback underneath. */
const CONTAINED_EVENTS = ["pointerdown", "pointerup", "click", "dblclick"] as const;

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
    holder.innerHTML = skinMarkup(live);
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
    const layout = layoutFor(this.clientWidth);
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
