import { describe, expect, it } from "vitest";

import { parseFilterNames, toneMappingFor } from "./capabilities";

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
