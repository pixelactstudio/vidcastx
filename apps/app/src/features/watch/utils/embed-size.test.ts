import { describe, expect, it } from "vitest";

import { embedSize } from "#app/features/watch/utils/embed-size";

describe("embedSize", () => {
  it("sizes a 16:9 video to 640 by 360", () => {
    expect(embedSize("16:9")).toEqual({ width: 640, height: 360 });
  });

  it("keeps a portrait video within 360 high", () => {
    expect(embedSize("9:16")).toEqual({ width: 203, height: 360 });
  });

  it("keeps a 4:3 video within 360 high", () => {
    expect(embedSize("4:3")).toEqual({ width: 480, height: 360 });
  });

  it("falls back to 16:9 when the ratio is missing or malformed", () => {
    expect(embedSize(null)).toEqual({ width: 640, height: 360 });
    expect(embedSize("wide")).toEqual({ width: 640, height: 360 });
    expect(embedSize("0:9")).toEqual({ width: 640, height: 360 });
  });

  it("scales down to maxwidth, keeping the ratio", () => {
    expect(embedSize("16:9", { maxWidth: 320 })).toEqual({ width: 320, height: 180 });
  });

  it("scales down to maxheight, keeping the ratio", () => {
    expect(embedSize("16:9", { maxHeight: 180 })).toEqual({ width: 320, height: 180 });
  });

  it("honours the tighter of maxwidth and maxheight", () => {
    expect(embedSize("16:9", { maxWidth: 1000, maxHeight: 90 })).toEqual({ width: 160, height: 90 });
    expect(embedSize("16:9", { maxWidth: 160, maxHeight: 1000 })).toEqual({ width: 160, height: 90 });
  });

  it("never scales up", () => {
    expect(embedSize("16:9", { maxWidth: 4000, maxHeight: 4000 })).toEqual({ width: 640, height: 360 });
  });
});
