import { describe, expect, it } from "vitest";

import { parseFfmpegVersion, parseFilterNames, toneMappingFor } from "./capabilities";

const LISTING = `Filters:
  T.. = Timeline support
  .S. = Slice threading
  ... = Source or sink filter
 ... abench            A->A       Benchmark part of a filtergraph.
 TSC bwdif             V->V       Deinterlace the input image.
 .S. scale             V->V       Scale the input video size and/or convert the image format.
 .S. tonemap           V->V       Conversion to/from different dynamic ranges.
 .S. zscale            V->V       Apply resizing, colorspace and bit depth conversion.
 ... testsrc2          |->V       Generate another test pattern.`;

describe("parseFilterNames", () => {
  it("reads the filter names out of ffmpeg -filters", () => {
    const names = parseFilterNames(LISTING);
    expect([...names].toSorted()).toEqual(["abench", "bwdif", "scale", "testsrc2", "tonemap", "zscale"]);
  });
});

describe("toneMappingFor (TX-04)", () => {
  it("uses zscale when FFmpeg has zimg and tonemap", () => {
    expect(toneMappingFor(parseFilterNames(LISTING))).toBe("zscale");
  });

  it("falls back when either filter is missing", () => {
    expect(toneMappingFor(new Set(["tonemap", "scale"]))).toBe("none");
    expect(toneMappingFor(new Set(["zscale"]))).toBe("none");
  });
});

describe("parseFfmpegVersion", () => {
  it("reads release, distribution and git builds", () => {
    expect(parseFfmpegVersion("ffmpeg version 7.1 Copyright (c) 2000-2024")).toBe("7.1");
    expect(parseFfmpegVersion("ffmpeg version 6.1.1-3ubuntu5 Copyright")).toBe("6.1.1");
    expect(parseFfmpegVersion("ffmpeg version n7.1.2-1 Copyright")).toBe("7.1.2");
    expect(parseFfmpegVersion("ffmpeg version N-118000-gabc Copyright")).toBeNull();
  });
});
