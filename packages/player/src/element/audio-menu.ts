import { CONTAINED_EVENTS, MENU_KEYS, nextIndex } from "./chapters-menu";
import { adoptStyles, AUDIO_MENU_CSS } from "./styles";

/** Fired (bubbling, composed) when the viewer picks an audio track. */
export interface AudioSelectDetail {
  /** The rendition's index in hls.js's `audioTracks`. */
  index: number;
}

/**
 * The audio menu of `<vidcastx-player>` (TX-30, MKT-09): a button in the
 * corner of the video that lists the audio renditions of the stream (the
 * file's tracks, dubs, an audio description), each one a button that
 * switches to it. Shown only when there are at least two. A disclosure like
 * the chapters menu: Tab and the arrow keys move between the tracks, Escape
 * closes the list, and the track playing now is marked `aria-current`.
 */
export class VidcastxAudioMenuElement extends HTMLElement {
  static readonly tagName = "vidcastx-audio-menu";

  readonly #trigger: HTMLButtonElement;
  readonly #list: HTMLUListElement;
  #items: HTMLButtonElement[] = [];
  #current = -1;
  /** Called while the list is open, so the player keeps its controls (and this menu) shown. */
  onOpenChange: ((open: boolean) => void) | null = null;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    adoptStyles(root, AUDIO_MENU_CSS);

    this.#trigger = document.createElement("button");
    this.#trigger.type = "button";
    this.#trigger.className = "trigger";
    this.#trigger.textContent = "Audio";
    this.#trigger.setAttribute("aria-expanded", "false");
    this.#trigger.setAttribute("aria-controls", "audio-tracks");
    this.#trigger.setAttribute("part", "trigger");
    this.#trigger.addEventListener("click", () => {
      this.#setOpen(!this.open);
    });

    this.#list = document.createElement("ul");
    this.#list.id = "audio-tracks";
    this.#list.className = "list";
    this.#list.hidden = true;
    this.#list.setAttribute("aria-label", "Audio");
    this.#list.setAttribute("part", "list");

    root.append(this.#trigger, this.#list);
    root.addEventListener("keydown", (event) => {
      if (event instanceof KeyboardEvent) this.#onKeydown(event);
    });
    root.addEventListener("focusout", (event) => {
      if (event instanceof FocusEvent) this.#onFocusOut(event);
    });
    for (const type of CONTAINED_EVENTS) {
      this.addEventListener(type, (event) => {
        event.stopPropagation();
      });
    }
  }

  /** Whether the list is open. */
  get open(): boolean {
    return !this.#list.hidden;
  }

  /** Shows these track labels, `current` playing; the menu stays hidden with fewer than two. */
  setTracks(labels: readonly string[], current: number): void {
    this.#setOpen(false);
    this.#items = labels.map((label, index) => this.#renderItem(label, index));
    this.#list.replaceChildren(
      ...this.#items.map((item) => {
        const row = document.createElement("li");
        row.append(item);
        return row;
      }),
    );
    this.#current = -1;
    this.setCurrent(current);
    this.toggleAttribute("data-has-tracks", labels.length > 1);
  }

  /** Marks the track playing now (-1 for none). */
  setCurrent(index: number): void {
    if (index === this.#current) return;
    this.#items[this.#current]?.removeAttribute("aria-current");
    this.#items[index]?.setAttribute("aria-current", "true");
    this.#current = index;
  }

  #renderItem(label: string, index: number): HTMLButtonElement {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "item";
    item.setAttribute("part", "item");
    item.textContent = label;
    item.addEventListener("click", () => {
      this.setCurrent(index);
      this.dispatchEvent(
        new CustomEvent<AudioSelectDetail>("vidcastx-audio-select", {
          detail: { index },
          bubbles: true,
          composed: true,
        }),
      );
      this.#setOpen(false);
      this.#trigger.focus();
    });
    return item;
  }

  #setOpen(open: boolean): void {
    if (open === this.open) return;
    this.#list.hidden = !open;
    this.#trigger.setAttribute("aria-expanded", String(open));
    if (open) {
      document.addEventListener("pointerdown", this.#onOutsidePointer, true);
    } else {
      document.removeEventListener("pointerdown", this.#onOutsidePointer, true);
    }
    this.onOpenChange?.(open);
    if (open) (this.#items[Math.max(this.#current, 0)] ?? this.#trigger).focus();
  }

  /** Closes the list when the viewer presses anywhere outside the menu. */
  readonly #onOutsidePointer = (event: PointerEvent): void => {
    if (!event.composedPath().includes(this)) this.#setOpen(false);
  };

  disconnectedCallback(): void {
    this.#setOpen(false);
  }

  #onKeydown(event: KeyboardEvent): void {
    if (!MENU_KEYS.has(event.key)) return;
    // Keep the player's own shortcuts (Space plays, arrows seek) out of the menu.
    event.stopPropagation();
    if (event.key === "Escape" && this.open) {
      event.preventDefault();
      this.#setOpen(false);
      this.#trigger.focus();
      return;
    }
    if (!this.open || this.#items.length === 0) return;
    const active = this.shadowRoot?.activeElement;
    const focused = active instanceof HTMLButtonElement ? this.#items.indexOf(active) : -1;
    const next = nextIndex(event.key, focused, this.#items.length - 1);
    if (next === null) return;
    event.preventDefault();
    this.#items[next]?.focus();
  }

  /** Closes the list when keyboard focus leaves the menu. */
  #onFocusOut(event: FocusEvent): void {
    const target = event.relatedTarget;
    if (!this.open || !(target instanceof Node)) return;
    if (this.shadowRoot?.contains(target)) return;
    this.#setOpen(false);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "vidcastx-audio-menu": VidcastxAudioMenuElement;
  }
  interface HTMLElementEventMap {
    "vidcastx-audio-select": CustomEvent<AudioSelectDetail>;
  }
}
