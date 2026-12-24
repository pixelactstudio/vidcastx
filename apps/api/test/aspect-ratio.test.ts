import { aspectRatioOf } from "@server/modules/v1/videos/aspect-ratio";
import { describe, expect, it } from "vitest";

describe("aspectRatioOf", () => {
  it.each([
    [1920, 1080, "16:9"],
    [1366, 768, "16:9"],
    [1080, 1920, "9:16"],
    [640, 480, "4:3"],
    [1080, 1080, "1:1"],
    [1080, 1350, "4:5"],
    [1920, 800, "12:5"],
  ])("names %i×%i %s", (width, height, ratio) => {
    expect(aspectRatioOf({ width, height })).toBe(ratio);
  });

  it("is null without a picture", () => {
    expect(aspectRatioOf({ width: 0, height: 0 })).toBeNull();
  });
});
