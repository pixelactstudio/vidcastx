import type { Setting, SettingKey } from "../core/settings";
import type { IconName } from "./icons";
import { formatTimestamp } from "../core/tracks";
import { iconMarkup } from "./icons";

/** What the menu shows: the settings and their extra row, or the chapters. */
export interface MenuContent {
  settings: readonly Setting[];
  chapters: readonly { text: string; startTime: number }[];
  /** The chapter playing now; -1 for none. */
  chapter: number;
  /** The labels of the host's link rows (the `menu-links` attribute), above its own row. */
  links: readonly string[];
  /** The label of the host's own row (the `menu-action` attribute); null for none. */
  action: string | null;
}

/** What the viewer picked. */
export type MenuChoice =
  | { kind: "setting"; key: SettingKey; value: string }
  | { kind: "chapter"; startTime: number }
  | { kind: "action"; label: string };

export type MenuView = "settings" | "chapters" | SettingKey;

const EMPTY: MenuContent = { settings: [], chapters: [], chapter: -1, links: [], action: null };
const ICONS: Record<SettingKey, IconName> = {
  captions: "captions",
  audio: "audio",
  quality: "quality",
  speed: "speed",
};

/** Where an arrow, Home or End key moves focus among `last + 1` items; null for other keys. */
function nextIndex(key: string, focused: number, last: number): number | null {
  switch (key) {
    case "ArrowDown": {
      return focused >= last ? 0 : focused + 1;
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

function span(className: string, text: string): HTMLSpanElement {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

function iconElement(name: IconName): Element {
  const holder = document.createElement("template");
  holder.innerHTML = iconMarkup(name);
  const icon = holder.content.firstElementChild;
  if (!icon) throw new TypeError(`no icon ${name}`);
  return icon;
}

function iconButton(className: string, icon: IconName, label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.setAttribute("aria-label", label);
  button.append(iconElement(icon));
  return button;
}

/**
 * The menu of `<vidcastx-player>`: the settings (captions, audio, quality, speed and the host's own
 * rows), each with a page of its own, or the chapters. A popup over a wide player; over a small one
 * it covers the picture and has a close button. Arrow keys, Home and End move between the rows,
 * right opens a page, left and Escape go back or close, and focus returns to the button that opened it.
 */
export class VidcastxMenuElement extends HTMLElement {
  static readonly tagName = "vidcastx-menu";

  onSelect: ((choice: MenuChoice) => void) | null = null;
  onOpenChange: ((open: boolean) => void) | null = null;

  #content: MenuContent = EMPTY;
  /** What is on screen, to leave it alone while nothing about it changed. */
  #rendered = "";
  #view: MenuView = "settings";
  #trigger: HTMLElement | null = null;

  constructor() {
    super();
    this.addEventListener("keydown", (event) => {
      this.#onKeydown(event);
    });
    this.addEventListener("focusout", (event) => {
      if (!(event.relatedTarget instanceof Node) || this.contains(event.relatedTarget)) return;
      this.close();
    });
  }

  connectedCallback(): void {
    this.hidden = this.#trigger === null;
  }

  disconnectedCallback(): void {
    this.close();
  }

  get open(): boolean {
    return this.#trigger !== null;
  }

  /** Opens the settings or the chapters for `trigger`, or closes them when it opened them already. */
  toggle(view: "settings" | "chapters", trigger: HTMLElement): void {
    const again = this.#trigger === trigger;
    this.close(again);
    if (again) return;
    this.#trigger = trigger;
    trigger.setAttribute("aria-expanded", "true");
    this.hidden = false;
    document.addEventListener("pointerdown", this.#onOutsidePointer, true);
    this.#show(view);
    this.onOpenChange?.(true);
    this.#focusStart();
  }

  close(restoreFocus = false): void {
    const trigger = this.#trigger;
    if (!trigger) return;
    this.#trigger = null;
    this.#rendered = "";
    document.removeEventListener("pointerdown", this.#onOutsidePointer, true);
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger.focus();
    this.hidden = true;
    this.replaceChildren();
    this.onOpenChange?.(false);
  }

  update(content: MenuContent): void {
    this.#content = content;
    if (!this.open) return;
    const view = this.#view;
    const gone = view !== "settings" && view !== "chapters" && !content.settings.some((entry) => entry.key === view);
    const buttons = this.#buttons();
    const active = this.#active();
    const focused = active ? buttons.indexOf(active) : -1;
    if (!this.#show(gone ? "settings" : view) || focused < 0) return;
    this.#buttons()[focused]?.focus();
  }

  /** Draws `view`; false when it is on screen as it would be drawn. */
  #show(view: MenuView): boolean {
    this.#view = view;
    const signature = JSON.stringify([view, this.#content]);
    if (signature === this.#rendered) return false;
    this.#rendered = signature;
    this.dataset.view = view;
    if (view === "settings") this.#renderSettings();
    else if (view === "chapters") this.#renderChapters();
    else this.#renderSetting(view);
    return true;
  }

  #renderSettings(): void {
    const rows = this.#content.settings.map((setting) =>
      this.#row(ICONS[setting.key], setting.label, setting.value, () => {
        this.#show(setting.key);
        this.#focusStart();
      }),
    );
    const { links, action } = this.#content;
    const pick = (label: string) => () => {
      this.#pick({ kind: "action", label });
    };
    rows.push(...links.map((label) => this.#command("link", label, pick(label))));
    if (action !== null) rows.push(this.#row("flag", action, "", pick(action)));
    this.#render("Settings", rows);
  }

  #renderSetting(key: SettingKey): void {
    const setting = this.#content.settings.find((entry) => entry.key === key);
    if (!setting) return;
    const items = setting.options.map((option) =>
      this.#choice(option.label, option.hint ?? "", option.checked, () => {
        this.#pick({ kind: "setting", key, value: option.value });
      }),
    );
    const back = document.createElement("button");
    back.type = "button";
    back.className = "menu-back";
    back.setAttribute("aria-label", "Back to settings");
    back.append(iconElement("chevron-left"));
    back.addEventListener("click", () => {
      this.#back(key);
    });
    this.#render(setting.label, items, back);
  }

  #renderChapters(): void {
    const items = this.#content.chapters.map((chapter, index) =>
      this.#choice(chapter.text, formatTimestamp(chapter.startTime), index === this.#content.chapter, () => {
        this.#pick({ kind: "chapter", startTime: chapter.startTime });
      }),
    );
    this.#render("Chapters", items);
  }

  #render(title: string, items: HTMLButtonElement[], back?: HTMLButtonElement): void {
    const head = document.createElement("div");
    head.className = "menu-head";
    const heading = document.createElement("h2");
    heading.className = "menu-title";
    heading.textContent = title;
    const close = iconButton("menu-close", "close", "Close");
    close.addEventListener("click", () => {
      this.close(true);
    });
    head.append(...(back ? [back] : []), heading, close);

    const list = document.createElement("div");
    list.className = "menu-list";
    list.setAttribute("role", "menu");
    list.setAttribute("aria-label", title);
    list.append(...items);

    // The settings' first page is a list of rows alone over a wide player: the head is for small ones.
    head.classList.toggle("menu-head-root", this.#view === "settings");
    this.replaceChildren(head, list);
  }

  #item(label: string, note: string): HTMLButtonElement {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "menu-item";
    item.setAttribute("part", "item");
    item.append(span("menu-label", label));
    if (note !== "") item.append(span("menu-value", note));
    return item;
  }

  #row(icon: IconName, label: string, value: string, activate: () => void): HTMLButtonElement {
    const item = this.#item(label, value);
    item.setAttribute("role", "menuitem");
    item.prepend(iconElement(icon));
    item.append(iconElement("chevron-right"));
    item.dataset.submenu = "";
    item.addEventListener("click", activate);
    return item;
  }

  /** A row that does something at once: an icon and a label, no page behind it. */
  #command(icon: IconName, label: string, activate: () => void): HTMLButtonElement {
    const item = this.#item(label, "");
    item.setAttribute("role", "menuitem");
    item.prepend(iconElement(icon));
    item.addEventListener("click", activate);
    return item;
  }

  #choice(label: string, note: string, checked: boolean, activate: () => void): HTMLButtonElement {
    const item = this.#item(label, note);
    item.setAttribute("role", "menuitemradio");
    item.setAttribute("aria-checked", String(checked));
    item.prepend(iconElement("check"));
    item.addEventListener("click", activate);
    return item;
  }

  #pick(choice: MenuChoice): void {
    this.close(true);
    this.onSelect?.(choice);
  }

  /** From a setting's page to the settings, on the row it was opened from. */
  #back(key: SettingKey): void {
    this.#show("settings");
    const index = this.#content.settings.findIndex((setting) => setting.key === key);
    this.querySelectorAll<HTMLButtonElement>(".menu-item")[index]?.focus();
  }

  #buttons(): HTMLButtonElement[] {
    // Those the layout shows: the close button is for small players only.
    return [...this.querySelectorAll("button")].filter((button) => button.getClientRects().length > 0);
  }

  #active(): HTMLButtonElement | null {
    const root = this.getRootNode();
    const active = root instanceof ShadowRoot || root instanceof Document ? root.activeElement : null;
    return active instanceof HTMLButtonElement && this.contains(active) ? active : null;
  }

  #focusStart(): void {
    const start =
      this.querySelector<HTMLButtonElement>('.menu-item[aria-checked="true"]') ??
      this.querySelector<HTMLButtonElement>(".menu-item");
    start?.focus();
  }

  readonly #onOutsidePointer = (event: PointerEvent): void => {
    const path = event.composedPath();
    // Its own button closes it on the click that follows.
    if (path.includes(this) || (this.#trigger && path.includes(this.#trigger))) return;
    this.close();
  };

  #onKeydown(event: KeyboardEvent): void {
    if (event.key === "Tab") return;
    // The player's own shortcuts (Space plays, arrows seek) stay out of the menu.
    event.stopPropagation();
    const view = this.#view;
    const inPage = view !== "settings" && view !== "chapters";
    const active = this.#active();
    if (event.key === "Escape" || (event.key === "ArrowLeft" && inPage)) {
      event.preventDefault();
      if (inPage) this.#back(view);
      else this.close(true);
      return;
    }
    if (event.key === "ArrowRight" && active && "submenu" in active.dataset) {
      event.preventDefault();
      active.click();
      return;
    }
    const buttons = this.#buttons();
    const next = nextIndex(event.key, active ? buttons.indexOf(active) : -1, buttons.length - 1);
    if (next === null) return;
    event.preventDefault();
    buttons[next]?.focus();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "vidcastx-menu": VidcastxMenuElement;
  }
}
