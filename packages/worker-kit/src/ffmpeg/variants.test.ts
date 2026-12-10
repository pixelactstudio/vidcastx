import { describe, expect, it } from "vitest";

import { buildStreamVariants } from "./variants";

const heights = (sourceHeight: number, fps = 30) => buildStreamVariants(sourceHeight, fps).map((v) => v.height);

describe("buildStreamVariants", () => {
  it("emits the full ladder for a 1080p source", () => {
    expect(heights(1080)).toEqual([1080, 720, 480]);
  });

  it("emits the full ladder for sources taller than the top rung", () => {
    expect(heights(2160)).toEqual([1080, 720, 480]);
  });

  it("drops rungs above the source height", () => {
    expect(heights(720)).toEqual([720, 480]);
    expect(heights(1000)).toEqual([720, 480]);
  });

  it("keeps a rung equal to the source height", () => {
    expect(heights(480)).toEqual([480]);
  });

  it("emits a single rung at the source height when the source is below the lowest rung", () => {
    expect(heights(360)).toEqual([360]);
    expect(buildStreamVariants(360, 30)[0]?.name).toBe("360p");
  });

  it("rounds odd source heights down to an even rung height", () => {
    expect(heights(361)).toEqual([360]);
    expect(heights(145)).toEqual([144]);
  });

  it("never emits a rung with a zero height", () => {
    expect(heights(1)).toEqual([2]);
  });

  it("scales the bitrate of a sub-ladder rung down with its size", () => {
    const [small] = buildStreamVariants(240, 30);
    const [lowest] = buildStreamVariants(480, 30);
    expect(small?.bitrate).toBeLessThan(lowest?.bitrate ?? 0);
    expect(small?.bitrate).toBeGreaterThan(0);
  });

  it("caps the frame rate at 30 below 720p and adds high-fps rungs only from 720p up", () => {
    const variants = buildStreamVariants(1080, 60);
    expect(variants.map((v) => v.name)).toEqual(["1080p", "1080p60", "720p", "720p60", "480p"]);
    expect(variants.find((v) => v.name === "480p")?.fps).toBe(30);
  });

  it("halves a 50 fps source to 25 and adds a 50 fps rung, instead of resampling it to 30", () => {
    const variants = buildStreamVariants(1080, 50);
    expect(variants.map((v) => [v.name, v.fps])).toEqual([
      ["1080p", 25],
      ["1080p50", 50],
      ["720p", 25],
      ["720p50", 50],
      ["480p", 25],
    ]);
  });

  it("halves a 48 fps source to 24", () => {
    expect(buildStreamVariants(720, 48).map((v) => [v.name, v.fps])).toEqual([
      ["720p", 24],
      ["720p48", 48],
      ["480p", 24],
    ]);
  });

  it("does not interpolate frame rate above the source", () => {
    expect(buildStreamVariants(1080, 24).every((v) => v.fps === 24)).toBe(true);
  });
});
