import { describe, expect, it } from "vitest";

import { thumbnailOffsetSeconds } from "./offsets";

describe("thumbnailOffsetSeconds", () => {
  it("uses 3 seconds for ordinary clips", () => {
    expect(thumbnailOffsetSeconds(60)).toBe(3);
    expect(thumbnailOffsetSeconds(12)).toBe(3);
  });

  it("clamps to a quarter of the duration for clips shorter than 12 seconds", () => {
    expect(thumbnailOffsetSeconds(8)).toBe(2);
    expect(thumbnailOffsetSeconds(2)).toBe(0.5);
  });

  it("stays strictly inside the clip so a frame always exists", () => {
    for (const duration of [0.4, 1, 2.9, 3, 5]) {
      expect(thumbnailOffsetSeconds(duration)).toBeLessThan(duration);
    }
  });

  it("falls back to the first frame when the duration is unknown", () => {
    expect(thumbnailOffsetSeconds(0)).toBe(0);
    expect(thumbnailOffsetSeconds(Number.NaN)).toBe(0);
  });
});
