import { describe, expect, it } from "vitest";

import { buildSimulcastArgs } from "./simulcast-args";

const INPUT = "rtsp://live-worker:secret@mediamtx:8554/live/ls_1";
const TARGET = "rtmp://a.rtmp.youtube.com/live2/key";

describe("buildSimulcastArgs", () => {
  it("copies an encoder's stream into FLV", () => {
    const args = buildSimulcastArgs(INPUT, TARGET);
    expect(args.join(" ")).toContain("-c copy -f flv");
    expect(args).not.toContain("libx264");
    expect(args.at(-1)).toBe(TARGET);
  });

  it("re-encodes a browser's VP8 and Opus to H.264 and AAC, stamped as packets arrive", () => {
    const args = buildSimulcastArgs(INPUT, TARGET, { browserSource: true });
    const joined = args.join(" ");
    expect(joined).toContain("-c:v libx264");
    expect(joined).toContain("-c:a aac");
    expect(joined).toContain("-use_wallclock_as_timestamps 1");
    expect(args).not.toContain("copy");
    // Input options come before the input.
    expect(args.indexOf("-use_wallclock_as_timestamps")).toBeLessThan(args.indexOf("-i"));
    expect(args.at(-1)).toBe(TARGET);
  });
});
