import { describe, expect, it } from "vitest";

import { fixtureFileName, mediaFixtureArgs, rotateFixtureArgs } from "./media";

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

const valueAfter = (args: string[], flag: string) => args[args.indexOf(flag) + 1];

describe("mediaFixtureArgs for HDR", () => {
  it("encodes 10-bit BT.2020 tagged with the HLG transfer", () => {
    const args = mediaFixtureArgs("/tmp/out.mp4", { hdr: "hlg" });

    expect(args[args.indexOf("-pix_fmt") + 1]).toBe("yuv420p10le");
    expect(args[args.indexOf("-color_primaries") + 1]).toBe("bt2020");
    expect(args[args.indexOf("-color_trc") + 1]).toBe("arib-std-b67");
    expect(args[args.indexOf("-colorspace") + 1]).toBe("bt2020nc");
    // FFmpeg 7 tags the stream from the frames, so the frames carry the tags too.
    expect(valueAfter(args, "-vf")).toBe("setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc");
  });

  it("tags PQ as smpte2084", () => {
    const args = mediaFixtureArgs("/tmp/out.mp4", { hdr: "pq" });

    expect(args[args.indexOf("-color_trc") + 1]).toBe("smpte2084");
  });

  it("adds no colour tags to an SDR clip", () => {
    expect(mediaFixtureArgs("/tmp/out.mp4")).not.toContain("-color_trc");
  });
});

describe("mediaFixtureArgs for real-world sources", () => {
  it("renders an exact NTSC rate", () => {
    expect(mediaFixtureArgs("/tmp/out.mp4", { frameRate: "30000/1001" })).toContain(
      "testsrc2=size=320x240:rate=30000/1001:duration=2",
    );
  });

  it("upmixes the tone to the requested channel count", () => {
    expect(valueAfter(mediaFixtureArgs("/tmp/out.mp4", { audioChannels: 6 }), "-ac")).toBe("6");
  });

  it("encodes interlaced fields, top field first", () => {
    const args = mediaFixtureArgs("/tmp/out.mp4", { interlaced: true });
    expect(valueAfter(args, "-vf")).toBe("setfield=tff");
    expect(valueAfter(args, "-flags")).toBe("+ildct+ilme");
    expect(valueAfter(args, "-top")).toBe("1");
  });

  it("writes a live WebM with VP8 and Opus, the way MediaRecorder does", () => {
    const options = { container: "webm-live" } as const;
    const args = mediaFixtureArgs("/tmp/out.webm", options);
    expect(valueAfter(args, "-c:v")).toBe("libvpx");
    expect(valueAfter(args, "-c:a")).toBe("libopus");
    expect(valueAfter(args, "-live")).toBe("1");
    expect(fixtureFileName(options)).toBe("fixture.webm");
    expect(fixtureFileName()).toBe("fixture.mp4");
  });

  it("keeps the index at the end of a file that will be truncated", () => {
    expect(mediaFixtureArgs("/tmp/out.mp4")).toContain("+faststart");
    expect(mediaFixtureArgs("/tmp/out.mp4", { truncated: true })).not.toContain("+faststart");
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
