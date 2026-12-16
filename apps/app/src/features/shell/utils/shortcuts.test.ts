import { describe, expect, it } from "vitest";

import { isPaletteShortcut, paletteShortcutLabel } from "./shortcuts";

describe("isPaletteShortcut", () => {
  it("takes ⌘K and Ctrl+K, in either case", () => {
    expect(isPaletteShortcut({ key: "k", metaKey: true, ctrlKey: false })).toBe(true);
    expect(isPaletteShortcut({ key: "K", metaKey: false, ctrlKey: true })).toBe(true);
  });

  it("ignores a plain K and other shortcuts", () => {
    expect(isPaletteShortcut({ key: "k", metaKey: false, ctrlKey: false })).toBe(false);
    expect(isPaletteShortcut({ key: "j", metaKey: true, ctrlKey: false })).toBe(false);
  });
});

describe("paletteShortcutLabel", () => {
  it("writes the Mac shortcut with the command key", () => {
    expect(paletteShortcutLabel("MacIntel")).toBe("⌘K");
    expect(paletteShortcutLabel("iPhone")).toBe("⌘K");
  });

  it("writes Ctrl elsewhere", () => {
    expect(paletteShortcutLabel("Win32")).toBe("Ctrl K");
    expect(paletteShortcutLabel("Linux x86_64")).toBe("Ctrl K");
  });
});
