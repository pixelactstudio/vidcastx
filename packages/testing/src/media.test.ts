import { describe, expect, it } from "vitest";

import { mediaFixtureArgs } from "./media";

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
