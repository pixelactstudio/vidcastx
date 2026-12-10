import { describe, expect, it } from "vitest";

import { ladderContentType, playlistDurationSeconds } from "./hls";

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

describe("ladderContentType", () => {
  it("stores playlists, TS and fMP4 segments with their own types", () => {
    expect(ladderContentType("master.m3u8")).toBe("application/vnd.apple.mpegurl");
    expect(ladderContentType("720p_segment000.ts")).toBe("video/MP2T");
    expect(ladderContentType("hevc_1080p_segment000.m4s")).toBe("video/iso.segment");
    expect(ladderContentType("hevc_1080p_init.mp4")).toBe("video/mp4");
  });

  it("falls back to bytes for anything else", () => {
    expect(ladderContentType("notes")).toBe("application/octet-stream");
    expect(ladderContentType("x.bin")).toBe("application/octet-stream");
  });
});
