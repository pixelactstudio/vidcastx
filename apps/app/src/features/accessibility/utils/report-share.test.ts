import { describe, expect, it } from "vitest";

import { percentOf } from "./report-share";

describe("percentOf", () => {
  it("rounds to whole percent", () => {
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(2, 3)).toBe(67);
    expect(percentOf(3, 3)).toBe(100);
  });

  it("is 0 for an empty library", () => {
    expect(percentOf(0, 0)).toBe(0);
  });
});
