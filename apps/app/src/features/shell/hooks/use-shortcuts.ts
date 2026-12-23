import { useEffect, useRef } from "react";

import type { ShortcutId } from "#app/features/shell/utils/shortcuts";
import { isPaletteShortcut, isTyping, matchShortcut } from "#app/features/shell/utils/shortcuts";

/** How long the first key of a two-key shortcut waits for the second. */
const SEQUENCE_MS = 1000;

/** Listens for the app's shortcuts anywhere on the page, except while someone types. */
export function useShortcuts(onShortcut: (id: ShortcutId) => void, onPalette: () => void): void {
  const handlers = useRef({ onShortcut, onPalette });
  useEffect(() => {
    handlers.current = { onShortcut, onPalette };
  });

  useEffect(() => {
    let pending: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function onKeyDown(event: KeyboardEvent) {
      if (isPaletteShortcut(event)) {
        event.preventDefault();
        handlers.current.onPalette();
        return;
      }
      if (isTyping(event)) return;
      const result = matchShortcut(pending, event);
      pending = null;
      clearTimeout(timer);
      if (!result) return;
      event.preventDefault();
      if ("run" in result) {
        handlers.current.onShortcut(result.run);
        return;
      }
      pending = result.wait;
      timer = setTimeout(() => {
        pending = null;
      }, SEQUENCE_MS);
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      clearTimeout(timer);
    };
  }, []);
}
