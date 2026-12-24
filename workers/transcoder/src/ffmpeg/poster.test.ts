import { describe, expect, it } from "vitest";

import { buildPosterArgs } from "./poster";
import { buildPreviewArgs } from "./preview";

function valueAfter(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

describe("buildPosterArgs (TX-24)", () => {
  it("picks the most representative frame of a 10 second window, not whatever frame sits at the offset", () => {
    const args = buildPosterArgs("/tmp/in.mp4", "/tmp/poster.jpg", { atSeconds: 3 });
    expect(valueAfter(args, "-ss")).toBe("3");
    expect(valueAfter(args, "-t")).toBe("10");
    expect(valueAfter(args, "-vf")).toMatch(/^fps=2,scale=.*,thumbnail=n=20$/);
    expect(valueAfter(args, "-frames:v")).toBe("1");
    expect(args.at(-1)).toBe("/tmp/poster.jpg");
  });

  it("takes exactly the operator's frame when a poster time is set", () => {
    const args = buildPosterArgs("/tmp/in.mp4", "/tmp/poster.jpg", { atSeconds: 12.5, exact: true });
    expect(valueAfter(args, "-ss")).toBe("12.5");
    expect(args).not.toContain("-t");
    expect(valueAfter(args, "-vf")).not.toContain("thumbnail");
  });

  it("never upscales a small source", () => {
    expect(valueAfter(buildPosterArgs("/in", "/out"), "-vf")).toContain("min(iw,1280)");
  });

  it("tone maps and tags an HDR source", () => {
    const args = buildPosterArgs("/in", "/out", { picture: { interlaced: false, hdr: "hlg" } });
    expect(valueAfter(args, "-vf")).toContain("tonemap=");
    expect(valueAfter(args, "-color_trc")).toBe("bt709");
  });
});

describe("buildPreviewArgs (CFGM-14)", () => {
  it("takes the configured length from the start offset, at most 480 px, muted", () => {
    const args = buildPreviewArgs("/tmp/in.mp4", "/tmp/preview.webm", { startSeconds: 2, durationSeconds: 4 });
    expect(valueAfter(args, "-ss")).toBe("2");
    expect(valueAfter(args, "-t")).toBe("4");
    expect(valueAfter(args, "-vf")).toContain("min(iw,480)");
    expect(args).toContain("-an");
    expect(valueAfter(args, "-c:v")).toBe("libvpx-vp9");
  });

  it("defaults to six seconds from the start", () => {
    const args = buildPreviewArgs("/in", "/out");
    expect(valueAfter(args, "-ss")).toBe("0");
    expect(valueAfter(args, "-t")).toBe("6");
  });
});
