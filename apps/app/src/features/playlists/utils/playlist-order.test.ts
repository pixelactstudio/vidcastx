import { describe, expect, it } from "vitest";

import { appendNew, clampIndex, moveItem, nextIndex } from "./playlist-order";

describe("moveItem", () => {
  it("moves an item up and down", () => {
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
  });

  it("leaves the list alone for a move off either end", () => {
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 1, 2)).toEqual(["a", "b"]);
  });
});

describe("appendNew", () => {
  it("adds only what is missing, once", () => {
    expect(appendNew(["a", "b"], ["b", "c", "c", "d"])).toEqual(["a", "b", "c", "d"]);
  });
});

describe("nextIndex", () => {
  it("stops at the end", () => {
    expect(nextIndex(0, 2)).toBe(1);
    expect(nextIndex(1, 2)).toBeNull();
  });
});

describe("clampIndex", () => {
  it("falls back to the first video", () => {
    expect(clampIndex(undefined, 3)).toBe(0);
    expect(clampIndex(5, 3)).toBe(0);
    expect(clampIndex(-1, 3)).toBe(0);
    expect(clampIndex(2, 3)).toBe(2);
  });
});
