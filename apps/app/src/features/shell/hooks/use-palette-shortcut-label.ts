import { useEffect, useState } from "react";

import { paletteShortcutLabel } from "#app/features/shell/utils/shortcuts";

/** "⌘K" or "Ctrl K" for this visitor's platform; "⌘K" until the browser says (the server cannot know). */
export function usePaletteShortcutLabel(): string {
  const [label, setLabel] = useState("⌘K");
  useEffect(() => {
    setLabel(paletteShortcutLabel(navigator.userAgent));
  }, []);
  return label;
}
