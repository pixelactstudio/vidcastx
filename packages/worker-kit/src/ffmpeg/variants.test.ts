import { describe, expect, it } from "vitest";

import { buildStreamVariants, divideFrameRate, parseLadder, STANDARD_RUNGS } from "./variants";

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

describe("buildStreamVariants with options", () => {
  const fullLadder = { ladder: STANDARD_RUNGS };

  it("sizes a portrait source by its short side, so a phone clip gets a 1080p rendition (TX-03)", () => {
    const variants = buildStreamVariants(1920, 30, { sourceWidth: 1080 });
    expect(variants.map((v) => [v.name, v.portrait])).toEqual([
      ["1080p", true],
      ["720p", true],
      ["480p", true],
    ]);
  });

  it("uses an operator ladder and stops at maxHeight (CFGM-01)", () => {
    expect(buildStreamVariants(2160, 30, fullLadder).map((v) => v.height)).toEqual([
      2160, 1440, 1080, 720, 480, 360, 240,
    ]);
    expect(buildStreamVariants(2160, 30, { ...fullLadder, maxHeight: 1440 }).map((v) => v.height)).toEqual([
      1440, 1080, 720, 480, 360, 240,
    ]);
  });

  it("keeps an NTSC rate exact in the frame rate FFmpeg receives (TX-09)", () => {
    const [top] = buildStreamVariants(720, { num: 30_000, den: 1001 });
    expect(top?.frameRate).toBe("30000/1001");
    const highRates = buildStreamVariants(720, { num: 60_000, den: 1001 }).map((v) => v.frameRate);
    expect(highRates).toEqual(["30000/1001", "60000/1001", "30000/1001"]);
  });

  it("raises the bitrate of a high frame rate rung", () => {
    const [base, high] = buildStreamVariants(1080, 60);
    expect(high?.bitrate).toBeGreaterThan(base?.bitrate ?? 0);
  });
});

describe("divideFrameRate", () => {
  it("divides by the smallest whole number that reaches the cap", () => {
    expect(divideFrameRate({ num: 50, den: 1 }, 30)).toEqual({ num: 25, den: 1 });
    expect(divideFrameRate({ num: 60, den: 1 }, 30)).toEqual({ num: 30, den: 1 });
    expect(divideFrameRate({ num: 120, den: 1 }, 30)).toEqual({ num: 30, den: 1 });
    expect(divideFrameRate({ num: 60_000, den: 1001 }, 30)).toEqual({ num: 30_000, den: 1001 });
    expect(divideFrameRate({ num: 25, den: 1 }, 30)).toEqual({ num: 25, den: 1 });
  });
});

describe("parseLadder", () => {
  it("reads height:kbps pairs and sorts them top down", () => {
    expect(parseLadder("360:800, 1080:5000,720:2800")).toEqual([
      { height: 1080, bitrate: 5000 },
      { height: 720, bitrate: 2800 },
      { height: 360, bitrate: 800 },
    ]);
  });

  it("rejects malformed, odd, out-of-range and duplicate rungs", () => {
    expect(() => parseLadder("1080")).toThrow("not a ladder rung");
    expect(() => parseLadder("721:2800")).toThrow("not a ladder rung");
    expect(() => parseLadder("8640:5000")).toThrow("not a ladder rung");
    expect(() => parseLadder("720:50")).toThrow("not a ladder rung");
    expect(() => parseLadder("720:2800,720:3000")).toThrow("each height once");
    expect(() => parseLadder(" , ")).toThrow("at least one rung");
  });
});
