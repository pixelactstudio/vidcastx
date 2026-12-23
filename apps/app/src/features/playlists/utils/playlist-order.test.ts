import { describe, expect, it } from "vitest";

import { appendNew, clampIndex, nextIndex } from "./playlist-order";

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
