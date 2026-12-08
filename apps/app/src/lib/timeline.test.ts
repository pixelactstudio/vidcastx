import { describe, expect, it } from "vitest";

import { activeIndexAt } from "./timeline";

const items = [{ start: 0 }, { start: 10 }, { start: 25 }, { start: 60 }];

describe("activeIndexAt", () => {
  it("is -1 before the first item or when empty", () => {
    expect(activeIndexAt([{ start: 5 }], 2)).toBe(-1);
    expect(activeIndexAt([], 2)).toBe(-1);
  });

  it("finds the item that has started most recently", () => {
    expect(activeIndexAt(items, 0)).toBe(0);
    expect(activeIndexAt(items, 9.9)).toBe(0);
    expect(activeIndexAt(items, 10)).toBe(1);
    expect(activeIndexAt(items, 59)).toBe(2);
    expect(activeIndexAt(items, 600)).toBe(3);
  });
});
