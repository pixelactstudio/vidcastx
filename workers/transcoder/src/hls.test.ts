import { describe, expect, it } from "vitest";

import { playlistDurationSeconds } from "./hls";

describe("playlistDurationSeconds (TX-18)", () => {
  it("adds up the segment durations of a media playlist", () => {
    const playlist = [
      "#EXTM3U",
      "#EXT-X-TARGETDURATION:6",
      "#EXTINF:6.006000,",
      "720p_segment000.ts",
      "#EXTINF:6.006000,",
      "720p_segment001.ts",
      "#EXTINF:2.500000,",
      "720p_segment002.ts",
      "#EXT-X-ENDLIST",
    ].join("\n");
    expect(playlistDurationSeconds(playlist)).toBeCloseTo(14.512, 3);
  });

  it("is 0 for a playlist without segments", () => {
    expect(playlistDurationSeconds("#EXTM3U\n#EXT-X-ENDLIST\n")).toBe(0);
  });
});
