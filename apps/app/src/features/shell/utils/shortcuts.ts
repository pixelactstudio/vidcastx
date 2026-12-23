/** Whether a key press is ⌘K (or Ctrl+K), the command palette's shortcut. */
export function isPaletteShortcut(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey">): boolean {
  return event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
}

/** How to write the palette's shortcut on this platform. */
export function paletteShortcutLabel(platform: string): string {
  return /mac|iphone|ipad/i.test(platform) ? "⌘K" : "Ctrl K";
}

export type ShortcutId = "upload" | "import" | "folder" | "live" | "help" | "home" | "library" | "search" | "api-keys";

interface Shortcut {
  id: ShortcutId;
  /** The keys pressed one after another, as `KeyboardEvent.key` in lower case. */
  keys: readonly string[];
  shift?: boolean;
  label: string;
  /** How to write it. */
  hint: string;
  group: "Create" | "Go to" | "Help";
}

export const SHORTCUTS: readonly Shortcut[] = [
  { id: "upload", keys: ["u"], label: "Upload video", hint: "U", group: "Create" },
  { id: "import", keys: ["i"], label: "Import from URL", hint: "I", group: "Create" },
  { id: "folder", keys: ["n"], shift: true, label: "New folder", hint: "⇧ N", group: "Create" },
  { id: "live", keys: ["l"], label: "New live stream", hint: "L", group: "Create" },
  { id: "home", keys: ["g", "h"], label: "Home", hint: "G H", group: "Go to" },
  { id: "library", keys: ["g", "l"], label: "Library", hint: "G L", group: "Go to" },
  { id: "search", keys: ["g", "s"], label: "Search", hint: "G S", group: "Go to" },
  { id: "api-keys", keys: ["g", "k"], label: "API keys", hint: "G K", group: "Go to" },
  { id: "help", keys: ["?"], label: "Keyboard shortcuts", hint: "?", group: "Help" },
];

/** The shortcut of a "New" entry or a page, by its label. */
export function shortcutHint(label: string): string | undefined {
  return SHORTCUTS.find((shortcut) => shortcut.label === label)?.hint;
}

type KeyPress = Pick<KeyboardEvent, "key" | "shiftKey">;

/**
 * What a key press does after `pending` (the first key of a two-key shortcut, or null): a shortcut to run, a key
 * to wait on, or nothing.
 */
export function matchShortcut(pending: string | null, event: KeyPress): { run: ShortcutId } | { wait: string } | null {
  const key = event.key.toLowerCase();
  const typed = pending === null ? [key] : [pending, key];
  const match = SHORTCUTS.find(
    (shortcut) =>
      shortcut.keys.length === typed.length &&
      shortcut.keys.every((expected, index) => expected === typed[index]) &&
      // `?` needs Shift on most keyboards, so its own key says enough.
      (key === "?" || (shortcut.shift ?? false) === event.shiftKey),
  );
  if (match) return { run: match.id };
  const starts = SHORTCUTS.some((shortcut) => shortcut.keys.length > 1 && shortcut.keys[0] === key);
  return pending === null && starts && !event.shiftKey ? { wait: key } : null;
}

/** Whether a key press is typing or already means something else: in a field, a menu or a dialog, or with a modifier. */
export function isTyping(event: KeyboardEvent): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || event.repeat) return true;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest("input, textarea, select, [role=dialog], [role=alertdialog], [role=menu], [role=slider]") !== null
  );
}
