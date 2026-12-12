import type { ChapterCue } from "../core/tracks";
import { formatTimestamp } from "../core/tracks";
import { adoptStyles, CHAPTERS_CSS } from "./styles";

/** Fired (bubbling, composed) when the viewer picks a chapter. */
export interface ChapterSelectDetail {
  startTime: number;
}

/** Keys the menu handles itself; they must not reach the player's hotkeys (Space would also pause). */
export const MENU_KEYS = new Set(["Enter", " ", "Escape", "ArrowDown", "ArrowUp", "Home", "End"]);

/** Pointer and click events stay in the menu, so a click on it never toggles playback underneath. */
export const CONTAINED_EVENTS = ["pointerdown", "pointerup", "click", "dblclick"] as const;

/**
 * The chapters list of `<vidcastx-player>`: a button in the corner of the
 * video that opens the chapters, each one a button that seeks to it. A
 * disclosure, not an ARIA menu: Tab and the arrow keys move between the
 * chapters, Escape closes the list and returns focus to the button, and the
 * chapter playing now is marked `aria-current`.
 */
export class VidcastxChaptersElement extends HTMLElement {
  static readonly tagName = "vidcastx-chapters";

  readonly #trigger: HTMLButtonElement;
  readonly #list: HTMLOListElement;
  #items: HTMLButtonElement[] = [];
  #current = -1;
  /** Called while the list is open, so the player keeps its controls (and this menu) shown. */
  onOpenChange: ((open: boolean) => void) | null = null;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    adoptStyles(root, CHAPTERS_CSS);

    this.#trigger = document.createElement("button");
    this.#trigger.type = "button";
    this.#trigger.className = "trigger";
    this.#trigger.textContent = "Chapters";
    this.#trigger.setAttribute("aria-expanded", "false");
    this.#trigger.setAttribute("aria-controls", "chapters");
    this.#trigger.setAttribute("part", "trigger");
    this.#trigger.addEventListener("click", () => {
      this.#setOpen(!this.open);
    });

    this.#list = document.createElement("ol");
    this.#list.id = "chapters";
    this.#list.className = "list";
    this.#list.hidden = true;
    this.#list.setAttribute("aria-label", "Chapters");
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

  /** Whether the chapters list is open. */
  get open(): boolean {
    return !this.#list.hidden;
  }

  /** Shows these chapters; the menu stays hidden while there are none. */
  setChapters(chapters: readonly ChapterCue[]): void {
    this.#setOpen(false);
    this.#items = chapters.map((chapter, index) => this.#renderItem(chapter, index));
    this.#list.replaceChildren(
      ...this.#items.map((item) => {
        const row = document.createElement("li");
        row.append(item);
        return row;
      }),
    );
    this.#current = -1;
    this.toggleAttribute("data-has-chapters", chapters.length > 0);
  }

  /** Marks the chapter playing now (-1 for none). */
  setCurrent(index: number): void {
    if (index === this.#current) return;
    this.#items[this.#current]?.removeAttribute("aria-current");
    this.#items[index]?.setAttribute("aria-current", "true");
    this.#current = index;
  }

  #renderItem(chapter: ChapterCue, index: number): HTMLButtonElement {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "item";
    item.setAttribute("part", "item");
    const time = document.createElement("span");
    time.className = "time";
    time.textContent = formatTimestamp(chapter.startTime);
    const title = document.createElement("span");
    title.textContent = chapter.text;
    item.append(time, title);
    item.setAttribute("aria-label", `${chapter.text}, ${formatTimestamp(chapter.startTime)}`);
    item.dataset.index = String(index);
    item.addEventListener("click", () => {
      this.dispatchEvent(
        new CustomEvent<ChapterSelectDetail>("vidcastx-chapter-select", {
          detail: { startTime: chapter.startTime },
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
    const last = this.#items.length - 1;
    const next = nextIndex(event.key, focused, last);
    if (next === null) return;
    event.preventDefault();
    this.#items[next]?.focus();
  }

  /**
   * Closes the list when keyboard focus leaves the menu. Focus that goes
   * nowhere (a click on a button in Safari, which does not focus it) is left
   * to the outside-pointer check.
   */
  #onFocusOut(event: FocusEvent): void {
    const target = event.relatedTarget;
    if (!this.open || !(target instanceof Node)) return;
    if (this.shadowRoot?.contains(target)) return;
    this.#setOpen(false);
  }
}

/** Where an arrow, Home or End key moves focus in the list; null for keys that do not move it. */
export function nextIndex(key: string, focused: number, last: number): number | null {
  switch (key) {
    case "ArrowDown": {
      return focused < 0 || focused >= last ? 0 : focused + 1;
    }
    case "ArrowUp": {
      return focused <= 0 ? last : focused - 1;
    }
    case "Home": {
      return 0;
    }
    case "End": {
      return last;
    }
    default: {
      return null;
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "vidcastx-chapters": VidcastxChaptersElement;
  }
  interface HTMLElementEventMap {
    "vidcastx-chapter-select": CustomEvent<ChapterSelectDetail>;
  }
}
