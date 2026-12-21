import { describe, expect, it } from "vitest";

import { isPaletteShortcut, matchShortcut, paletteShortcutLabel, shortcutHint } from "./shortcuts";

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

describe("matchShortcut", () => {
  const press = (key: string, shiftKey = false) => ({ key, shiftKey });

  it("runs a one-key shortcut", () => {
    expect(matchShortcut(null, press("u"))).toEqual({ run: "upload" });
    expect(matchShortcut(null, press("?", true))).toEqual({ run: "help" });
  });

  it("tells ⇧N from N", () => {
    expect(matchShortcut(null, press("N", true))).toEqual({ run: "folder" });
    expect(matchShortcut(null, press("n"))).toBeNull();
  });

  it("waits for the second key of a sequence", () => {
    expect(matchShortcut(null, press("g"))).toEqual({ wait: "g" });
    expect(matchShortcut("g", press("k"))).toEqual({ run: "api-keys" });
    expect(matchShortcut("g", press("l"))).toEqual({ run: "library" });
    expect(matchShortcut("g", press("x"))).toBeNull();
  });
});

describe("shortcutHint", () => {
  it("finds the keys of an entry", () => {
    expect(shortcutHint("API keys")).toBe("G K");
    expect(shortcutHint("Webhooks")).toBeUndefined();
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
