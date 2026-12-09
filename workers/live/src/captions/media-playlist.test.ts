import { describe, expect, it } from "vitest";

import { nextChunk, parseMediaPlaylist } from "./media-playlist";

const PLAYLIST = [
  "#EXTM3U",
  "#EXT-X-VERSION:3",
  "#EXT-X-TARGETDURATION:2",
  "#EXT-X-MEDIA-SEQUENCE:7",
  "#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:00.000+0000",
  "#EXTINF:2.000000,",
  "lss_1_480p_00007.ts",
  "#EXTINF:2.000000,",
  "lss_1_480p_00008.ts",
  "#EXTINF:1.500000,",
  "lss_1_480p_00009.ts",
  "#EXT-X-DISCONTINUITY",
  "#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:20.000+0000",
  "#EXTINF:2.000000,",
  "lss_1_480p_00010.ts",
  "#EXTINF:2.000000,",
  "lss_1_480p_00011.ts",
  "",
].join("\n");

describe("parseMediaPlaylist", () => {
  it("reads the sequence, the durations and each segment's wall-clock start", () => {
    const playlist = parseMediaPlaylist(PLAYLIST);
    const start = Date.parse("2026-12-09T10:00:00.000Z");
    expect(playlist.mediaSequence).toBe(7);
    expect(playlist.segments.map((s) => s.sequence)).toEqual([7, 8, 9, 10, 11]);
    expect(playlist.segments.map((s) => s.duration)).toEqual([2, 2, 1.5, 2, 2]);
    expect(playlist.segments.map((s) => s.programDateTime)).toEqual([
      start,
      start + 2000,
      start + 4000,
      start + 20_000,
      start + 22_000,
    ]);
    expect(playlist.segments.map((s) => s.discontinuity)).toEqual([false, false, false, true, false]);
    expect(playlist.segments[0]?.uri).toBe("lss_1_480p_00007.ts");
  });

  it("has no times without a program date time, and no segments in an empty playlist", () => {
    const playlist = parseMediaPlaylist("#EXTM3U\n#EXTINF:2.0,\na.ts\n");
    expect(playlist.segments).toEqual([
      { sequence: 0, duration: 2, uri: "a.ts", programDateTime: null, discontinuity: false },
    ]);
    expect(parseMediaPlaylist("#EXTM3U\n#EXT-X-TARGETDURATION:2\n").segments).toEqual([]);
  });

  it("ignores a URI without a duration", () => {
    expect(parseMediaPlaylist("#EXTM3U\nstray.ts\n").segments).toEqual([]);
  });
});

describe("nextChunk", () => {
  const playlist = parseMediaPlaylist(PLAYLIST);

  it("takes three segments from the next one on", () => {
    expect(nextChunk(playlist, 7, 3)?.map((s) => s.sequence)).toEqual([7, 8, 9]);
  });

  it("waits until a chunk is complete", () => {
    expect(nextChunk(playlist, 10, 3)).toBeNull();
  });

  it("never spans a discontinuity: the chunk before it closes short", () => {
    expect(nextChunk(playlist, 8, 3)?.map((s) => s.sequence)).toEqual([8, 9]);
  });

  it("skips segments that already left the playlist", () => {
    expect(nextChunk(parseMediaPlaylist(PLAYLIST), 2, 2)?.map((s) => s.sequence)).toEqual([7, 8]);
  });
});
