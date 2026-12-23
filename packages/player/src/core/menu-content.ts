import type { Setting, SettingKey } from "./settings";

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

export type MenuView = "settings" | "chapters" | SettingKey;

/** What `view` shows of `content`, to compare: a change of anything else leaves the view on screen alone. */
export function viewSignature(view: MenuView, content: MenuContent): string {
  const { settings, chapters, chapter, links, action } = content;
  if (view === "settings") {
    return JSON.stringify([
      view,
      settings.map((setting) => [setting.key, setting.label, setting.value]),
      links,
      action,
    ]);
  }
  if (view === "chapters") return JSON.stringify([view, chapters, chapter]);
  return JSON.stringify([view, settings.find((setting) => setting.key === view)]);
}
