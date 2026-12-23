import type { DvrBar } from "../core/dvr";
import { formatBehindLive, isAtLive } from "../core/dvr";
import { formatTimestamp } from "../core/tracks";
import { adoptStyles, DVR_BAR_CSS } from "./styles";

/** Fired (bubbling, composed) when the viewer picks a time on the bar. */
export interface DvrSeekDetail {
  /** Seconds on the media timeline. */
  time: number;
}

/** Keys the slider handles itself; they must not reach the player's hotkeys (the arrows would seek twice). */
const SLIDER_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

/** Pointer and click events stay on the bar, so using it never toggles playback underneath. */
const CONTAINED_EVENTS = ["pointerdown", "pointerup", "click", "dblclick"] as const;

/** Arrow keys move the playhead this far; Page Up and Down ten times as far (the browser's own steps). */
const STEP_SECONDS = 5;

function spokenBehind(bar: DvrBar): string {
  if (bar.atLive) return "Live";
  return `${formatTimestamp(bar.behind)} behind live`;
}

/**
 * The DVR bar of a live stream in `<vidcastx-player>`, where a video's timeline is: a slider over the
 * times the viewer can seek back to (its start moves forward as the stream's
 * window slides) and how far behind live the playhead is. Picking a time
 * fires `vidcastx-dvr-seek`; going back to live is the skin's live button.
 *
 * `data-behind-live` carries the whole seconds behind live, and
 * `data-at-live` is present while the viewer watches live.
 */
export class VidcastxDvrBarElement extends HTMLElement {
  static readonly tagName = "vidcastx-dvr-bar";

  readonly #slider: HTMLInputElement;
  readonly #label: HTMLSpanElement;
  /** While the viewer drags, the bar follows the pointer, not the playhead. */
  #dragging = false;
  /** The player's live edge at the last update (`NaN` when unknown), for labelling a drag. */
  #liveEdgeStart = Number.NaN;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    adoptStyles(root, DVR_BAR_CSS);

    this.#slider = document.createElement("input");
    this.#slider.type = "range";
    this.#slider.className = "slider";
    this.#slider.step = String(STEP_SECONDS);
    this.#slider.setAttribute("aria-label", "Seek back in the live stream");
    this.#slider.setAttribute("part", "slider");

    this.#label = document.createElement("span");
    this.#label.className = "behind";
    this.#label.setAttribute("aria-hidden", "true");
    this.#label.setAttribute("part", "label");

    root.append(this.#slider, this.#label);

    this.#slider.addEventListener("pointerdown", () => {
      this.#dragging = true;
    });
    // A press that does not move the thumb fires no `change`: follow the playhead again once the
    // press is over (after the task, so a `change` that does come still reads the picked time).
    for (const type of ["pointerup", "pointercancel"] as const) {
      this.#slider.addEventListener(type, () => {
        setTimeout(() => {
          this.#dragging = false;
        }, 0);
      });
    }
    this.#slider.addEventListener("input", () => {
      this.#preview();
    });
    this.#slider.addEventListener("change", () => {
      this.#dragging = false;
      this.dispatchEvent(
        new CustomEvent<DvrSeekDetail>("vidcastx-dvr-seek", {
          detail: { time: Number(this.#slider.value) },
          bubbles: true,
          composed: true,
        }),
      );
    });
    this.#slider.addEventListener("keydown", (event) => {
      if (SLIDER_KEYS.has(event.key)) event.stopPropagation();
    });
    for (const type of CONTAINED_EVENTS) {
      this.addEventListener(type, (event) => {
        event.stopPropagation();
      });
    }
  }

  /** Shows `bar`, or hides the bar when there is nothing to seek in (null). `liveEdgeStart` labels drags. */
  update(bar: DvrBar | null, liveEdgeStart = Number.NaN): void {
    this.#liveEdgeStart = liveEdgeStart;
    this.toggleAttribute("data-active", bar !== null);
    if (!bar) {
      delete this.dataset.behindLive;
      delete this.dataset.atLive;
      return;
    }
    this.dataset.behindLive = String(Math.round(bar.behind));
    this.toggleAttribute("data-at-live", bar.atLive);
    if (this.#dragging) return;
    // `min` and `max` before `value`: the browser clamps the value to the range it has.
    this.#slider.min = String(bar.start);
    this.#slider.max = String(bar.end);
    this.#slider.value = String(bar.position);
    this.#slider.setAttribute("aria-valuetext", spokenBehind(bar));
    this.#label.textContent = formatBehindLive(bar);
    this.style.setProperty("--vidcastx-dvr-progress", `${String(this.#progress(bar.position, bar))}%`);
  }

  /** While dragging, label the time under the pointer instead of the playhead. */
  #preview(): void {
    const start = Number(this.#slider.min);
    const end = Number(this.#slider.max);
    const position = Number(this.#slider.value);
    const behind = end - position;
    const bar = { start, end, position, behind, atLive: isAtLive(position, end, this.#liveEdgeStart) };
    this.#label.textContent = formatBehindLive(bar);
    this.#slider.setAttribute("aria-valuetext", spokenBehind(bar));
    this.style.setProperty("--vidcastx-dvr-progress", `${String(this.#progress(position, bar))}%`);
  }

  #progress(position: number, bar: { start: number; end: number }): number {
    const span = bar.end - bar.start;
    return span > 0 ? ((position - bar.start) / span) * 100 : 100;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "vidcastx-dvr-bar": VidcastxDvrBarElement;
  }
  interface HTMLElementEventMap {
    "vidcastx-dvr-seek": CustomEvent<DvrSeekDetail>;
  }
}
