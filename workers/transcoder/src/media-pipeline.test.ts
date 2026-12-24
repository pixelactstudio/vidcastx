import { describe, expect, it } from "vitest";

import { keyInfoText } from "./encryption";
import {
  appendMasterVariants,
  measuredBandwidth,
  playlistSegments,
  renditionSize,
  segmentsCovering,
  topRenditionUri,
  videoCodecString,
} from "./hls-master";

const MEDIA = [
  "#EXTM3U",
  "#EXT-X-TARGETDURATION:6",
  "#EXTINF:6.000000,",
  "1080p_segment000.ts",
  "#EXTINF:6.000000,",
  "1080p_segment001.ts",
  "#EXTINF:3.000000,",
  "1080p_segment002.ts",
  "#EXT-X-ENDLIST",
].join("\n");

describe("master playlist edits (MKT-08)", () => {
  it("reads the segments of a media playlist", () => {
    expect(playlistSegments(MEDIA)).toEqual([
      { uri: "1080p_segment000.ts", seconds: 6 },
      { uri: "1080p_segment001.ts", seconds: 6 },
      { uri: "1080p_segment002.ts", seconds: 3 },
    ]);
  });

  it("measures peak and average bandwidth from segment sizes", () => {
    const sizes: Record<string, number> = { a: 750_000, b: 1_500_000 };
    const bandwidth = measuredBandwidth(
      [
        { uri: "a", seconds: 6 },
        { uri: "b", seconds: 6 },
      ],
      (uri) => sizes[uri] ?? 0,
    );
    expect(bandwidth).toEqual({ peak: 2_000_000, average: 1_500_000 });
  });

  it("appends HEVC renditions with their codecs and HDR range", () => {
    const master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n1080p_playlist.m3u8\n";
    const edited = appendMasterVariants(master, [
      {
        uri: "hevc_1080p_playlist.m3u8",
        peakBandwidth: 3000,
        averageBandwidth: 2000,
        width: 1920,
        height: 1080,
        frameRate: 30,
        codecs: `${videoCodecString("hevc", 1080, true)},mp4a.40.2`,
        hdr: "pq",
      },
    ]);
    expect(edited).toContain('CODECS="hvc1.2.4.L120.90,mp4a.40.2"');
    expect(edited).toContain("VIDEO-RANGE=PQ");
    expect(edited.trim().endsWith("hevc_1080p_playlist.m3u8")).toBe(true);
    expect(appendMasterVariants(master, [])).toBe(master);
  });

  it("sizes a rendition by its short side", () => {
    expect(renditionSize(3840, 2160, 1080, false)).toEqual({ width: 1920, height: 1080 });
    expect(renditionSize(1080, 1920, 720, true)).toEqual({ width: 720, height: 1280 });
    expect(videoCodecString("av1", 2160, false)).toBe("av01.0.13M.08");
  });
});

describe("HLS AES-128 (MKT-04)", () => {
  it("names the key by a URI the API swaps for its key route", () => {
    expect(keyInfoText("/w/hls.key", "00ff")).toBe("vidcastx-key\n/w/hls.key\n00ff\n");
  });
});

describe("image frames from the ladder (API-24)", () => {
  it("picks the top H.264 rendition, never an extra codec's", () => {
    const master = [
      "#EXTM3U",
      "#EXT-X-STREAM-INF:BANDWIDTH=5000000",
      "1080p_playlist.m3u8",
      "#EXT-X-STREAM-INF:BANDWIDTH=2800000",
      "720p_playlist.m3u8",
      "#EXT-X-STREAM-INF:BANDWIDTH=3000000",
      "hevc_1080p_playlist.m3u8",
    ].join("\n");
    expect(topRenditionUri(master)).toBe("1080p_playlist.m3u8");
    expect(topRenditionUri("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nhevc_720p_playlist.m3u8")).toBeNull();
  });

  it("downloads only the segments that cover the range", () => {
    const segments = playlistSegments(MEDIA);
    expect(segmentsCovering(segments, 7, 7)).toEqual({ segments: [segments[1]], startsAt: 6 });
    expect(segmentsCovering(segments, 5, 13).segments).toHaveLength(3);
    expect(segmentsCovering(segments, 99, 99)).toEqual({ segments: [segments[2]], startsAt: 12 });
  });
});
