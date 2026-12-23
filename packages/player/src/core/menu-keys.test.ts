import { describe, expect, it } from "vitest";

import { menuKeyAction } from "./menu-keys";

const settings = { page: false, submenu: true, focused: 0, count: 4 };
const speedPage = { page: true, submenu: false, focused: 2, count: 4 };

describe("menuKeyAction", () => {
  it("moves through the buttons and around the ends", () => {
    expect(menuKeyAction("ArrowDown", settings)).toBe(1);
    expect(menuKeyAction("ArrowDown", { ...settings, focused: 3 })).toBe(0);
    expect(menuKeyAction("ArrowUp", settings)).toBe(3);
    expect(menuKeyAction("ArrowUp", { ...settings, focused: 3 })).toBe(2);
    expect(menuKeyAction("Home", speedPage)).toBe(0);
    expect(menuKeyAction("End", speedPage)).toBe(3);
  });

  it("starts from an end when nothing has focus", () => {
    expect(menuKeyAction("ArrowDown", { ...settings, focused: -1 })).toBe(0);
    expect(menuKeyAction("ArrowUp", { ...settings, focused: -1 })).toBe(3);
  });

  it("opens a row's page with the right arrow, on rows that have one", () => {
    expect(menuKeyAction("ArrowRight", settings)).toBe("open");
    expect(menuKeyAction("ArrowRight", speedPage)).toBeNull();
  });

  it("leaves a page with the left arrow or Escape, and the list with Escape only", () => {
    expect(menuKeyAction("ArrowLeft", speedPage)).toBe("leave");
    expect(menuKeyAction("Escape", speedPage)).toBe("leave");
    expect(menuKeyAction("Escape", settings)).toBe("leave");
    expect(menuKeyAction("ArrowLeft", settings)).toBeNull();
  });

  it("leaves every other key alone", () => {
    expect(menuKeyAction("Enter", settings)).toBeNull();
    expect(menuKeyAction(" ", settings)).toBeNull();
    expect(menuKeyAction("k", settings)).toBeNull();
  });
});
