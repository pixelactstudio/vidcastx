import { describe, expect, it } from "vitest";

import { parseLivePath } from "./live-files";

describe("parseLivePath", () => {
  it("reads the stream and the file of a playlist or a segment", () => {
    expect(parseLivePath("/live/ls_1/index.m3u8")).toEqual({ streamId: "ls_1", file: "index.m3u8", kind: "m3u8" });
    expect(parseLivePath("/live/ls_1/lss_9_720p_00012.ts")).toEqual({
      streamId: "ls_1",
      file: "lss_9_720p_00012.ts",
      kind: "ts",
    });
    expect(parseLivePath("/live/ls_1/720p-0a1b2c3d4e5f_video1_seg12.mp4")).toEqual({
      streamId: "ls_1",
      file: "720p-0a1b2c3d4e5f_video1_seg12.mp4",
      kind: "mp4",
    });
    expect(parseLivePath("/live/ls_1/captions.m3u8")).toEqual({
      streamId: "ls_1",
      file: "captions.m3u8",
      kind: "m3u8",
    });
    expect(parseLivePath("/live/ls_1/lss_9_captions_00012.vtt")).toEqual({
      streamId: "ls_1",
      file: "lss_9_captions_00012.vtt",
      kind: "vtt",
    });
  });

  it("refuses other paths, other files and anything that could leave the folder", () => {
    expect(parseLivePath("/live/ls_1")).toBeNull();
    expect(parseLivePath("/live/ls_1/../secrets.m3u8")).toBeNull();
    expect(parseLivePath("/live/ls_1/sub/index.m3u8")).toBeNull();
    expect(parseLivePath("/live/ls_1/index.mkv")).toBeNull();
    expect(parseLivePath("/live/ls_1/captions-chunk.wav")).toBeNull();
    expect(parseLivePath("/health")).toBeNull();
  });
});
