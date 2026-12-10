import { describe, expect, it } from "vitest";

import { mediaFixtureArgs, rotateFixtureArgs } from "./media";

describe("mediaFixtureArgs", () => {
  it("renders lavfi test video and a tone into H.264 and AAC", () => {
    const args = mediaFixtureArgs("/tmp/out.mp4", { durationSeconds: 3, width: 640, height: 360, frameRate: 30 });

    expect(args).toContain("testsrc2=size=640x360:rate=30:duration=3");
    expect(args).toContain("sine=frequency=440:sample_rate=48000:duration=3");
    expect(args).toContain("libx264");
    expect(args).toContain("aac");
    expect(args.at(-1)).toBe("/tmp/out.mp4");
  });

  it("leaves the audio track out when asked", () => {
    const args = mediaFixtureArgs("/tmp/out.mp4", { audio: false });

    expect(args.some((arg) => arg.startsWith("sine="))).toBe(false);
    expect(args).not.toContain("aac");
  });
});

describe("mediaFixtureArgs for odd frame sizes", () => {
  it("crops an even source to the odd size and keeps it in 4:4:4", () => {
    const args = mediaFixtureArgs("/tmp/out.mp4", { width: 321, height: 241 });

    expect(args).toContain("testsrc2=size=322x242:rate=25:duration=2");
    expect(args).toContain("format=yuv444p,crop=321:241:exact=1");
    expect(args[args.indexOf("-pix_fmt") + 1]).toBe("yuv444p");
  });

  it("leaves even sizes in 4:2:0 without a crop", () => {
    const args = mediaFixtureArgs("/tmp/out.mp4", { width: 320, height: 240 });

    expect(args.some((arg) => arg.startsWith("format="))).toBe(false);
    expect(args[args.indexOf("-pix_fmt") + 1]).toBe("yuv420p");
  });
});

describe("mediaFixtureArgs for HDR", () => {
  it("encodes 10-bit BT.2020 tagged with the HLG transfer", () => {
    const args = mediaFixtureArgs("/tmp/out.mp4", { hdr: "hlg" });

    expect(args[args.indexOf("-pix_fmt") + 1]).toBe("yuv420p10le");
    expect(args[args.indexOf("-color_primaries") + 1]).toBe("bt2020");
    expect(args[args.indexOf("-color_trc") + 1]).toBe("arib-std-b67");
    expect(args[args.indexOf("-colorspace") + 1]).toBe("bt2020nc");
  });

  it("tags PQ as smpte2084", () => {
    const args = mediaFixtureArgs("/tmp/out.mp4", { hdr: "pq" });

    expect(args[args.indexOf("-color_trc") + 1]).toBe("smpte2084");
  });

  it("adds no colour tags to an SDR clip", () => {
    expect(mediaFixtureArgs("/tmp/out.mp4")).not.toContain("-color_trc");
  });
});

describe("rotateFixtureArgs", () => {
  it("copies the streams and sets the display rotation as an input option", () => {
    const args = rotateFixtureArgs("/tmp/in.mp4", "/tmp/out.mp4", 90);

    expect(args.slice(args.indexOf("-display_rotation"), args.indexOf("-display_rotation") + 4)).toEqual([
      "-display_rotation",
      "90",
      "-i",
      "/tmp/in.mp4",
    ]);
    expect(args).toContain("copy");
    expect(args.at(-1)).toBe("/tmp/out.mp4");
  });

  it("falls back to the rotate tag for FFmpeg older than 6.0", () => {
    const args = rotateFixtureArgs("/tmp/in.mp4", "/tmp/out.mp4", 270, "rotate-tag");

    expect(args).not.toContain("-display_rotation");
    expect(args).toContain("rotate=270");
  });
});
