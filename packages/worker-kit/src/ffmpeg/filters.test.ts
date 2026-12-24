import { describe, expect, it } from "vitest";

import { bt709TagArgs, DEINTERLACE_FILTER, fitWithin, PLAIN_PICTURE, pictureFilterChain } from "./filters";

describe("pictureFilterChain", () => {
  it("is just the resize for a plain progressive SDR source", () => {
    expect(pictureFilterChain(PLAIN_PICTURE, ["scale=-2:720"])).toBe("scale=-2:720");
  });

  it("deinterlaces first, so the resize sees whole frames (TX-17)", () => {
    expect(pictureFilterChain({ interlaced: true, hdr: null }, ["scale=-2:720"])).toBe(
      `${DEINTERLACE_FILTER},scale=-2:720`,
    );
  });

  it("tone maps an HDR source to 8-bit BT.709 after the resize (TX-04)", () => {
    const chain = pictureFilterChain({ interlaced: false, hdr: "pq" }, ["scale=-2:720"]);
    expect(chain.startsWith("scale=-2:720,zscale=")).toBe(true);
    expect(chain).toContain("tonemap=tonemap=hable");
    expect(chain.endsWith("format=yuv420p")).toBe(true);
  });

  it("only converts to 8 bits when this FFmpeg cannot tone map", () => {
    const chain = pictureFilterChain({ interlaced: false, hdr: "hlg" }, ["scale=-2:720"], "none");
    expect(chain).not.toContain("tonemap");
    expect(chain).not.toContain("zscale");
  });
});

describe("bt709TagArgs", () => {
  it("tags the output BT.709 only when the source was HDR", () => {
    expect(bt709TagArgs(PLAIN_PICTURE)).toEqual([]);
    expect(bt709TagArgs({ interlaced: false, hdr: "pq" }, ":v:0")).toEqual([
      "-colorspace:v:0",
      "bt709",
      "-color_primaries:v:0",
      "bt709",
      "-color_trc:v:0",
      "bt709",
    ]);
  });
});

describe("fitWithin", () => {
  it("shrinks to fit a square box, never enlarges, and keeps even sizes", () => {
    const filter = fitWithin(480);
    expect(filter).toContain("force_original_aspect_ratio=decrease");
    expect(filter).toContain("force_divisible_by=2");
    expect(filter).toContain("min(iw");
  });
});
