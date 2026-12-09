import { describe, expect, it } from "vitest";

import { oldestListedSegment, PRUNE_MARGIN_SEGMENTS, staleSegments } from "./segment-pruner";

/** A rendition playlist listing segments `numbers` of `rendition` in session `lss_1`. */
function playlist(rendition: string, numbers: number[]): string {
  return [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    "#EXT-X-TARGETDURATION:2",
    `#EXT-X-MEDIA-SEQUENCE:${String(numbers[0] ?? 0)}`,
    ...numbers.flatMap((n) => ["#EXTINF:2.000000,", `lss_1_${rendition}_${String(n).padStart(5, "0")}.ts`]),
    "",
  ].join("\n");
}

function files(rendition: string, from: number, to: number): string[] {
  return Array.from({ length: to - from + 1 }, (_, i) => `lss_1_${rendition}_${String(from + i).padStart(5, "0")}.ts`);
}

describe("oldestListedSegment", () => {
  it("finds the lowest segment number the playlist lists", () => {
    expect(oldestListedSegment(playlist("720p", [40, 41, 42]), "lss_1", "720p")).toBe(40);
  });

  it("only counts the rendition's own segments of this session", () => {
    const text = `${playlist("720p", [40, 41])}lss_2_720p_00001.ts\nlss_1_720p60_00002.ts\n`;
    expect(oldestListedSegment(text, "lss_1", "720p")).toBe(40);
    expect(oldestListedSegment(text, "lss_1", "480p")).toBeNull();
  });

  it("is null for a playlist with no segments yet", () => {
    expect(oldestListedSegment("#EXTM3U\n#EXT-X-VERSION:3\n", "lss_1", "720p")).toBeNull();
  });
});

describe("staleSegments", () => {
  it("keeps a margin of segments behind the window, a little more than FFmpeg's own", () => {
    expect(PRUNE_MARGIN_SEGMENTS).toBe(5);
  });

  it("picks the segments more than the margin older than the window, per rendition", () => {
    const stale = staleSegments({
      files: [...files("720p", 0, 29), ...files("720p60", 0, 29), "index.m3u8", "720p.m3u8"],
      playlists: new Map([
        ["720p", playlist("720p", [20, 21, 22, 23, 24, 25, 26, 27, 28, 29])],
        ["720p60", playlist("720p60", [25, 26, 27, 28, 29])],
      ]),
      sessionId: "lss_1",
    });

    // 720p: the window starts at 20, so 0–14 go and 15–19 stay. 720p60: starts at 25, 0–19 go.
    expect(stale.toSorted()).toEqual([...files("720p", 0, 14), ...files("720p60", 0, 19)].toSorted());
  });

  it("leaves a rendition without a playlist, other sessions' files and anything else alone", () => {
    const stale = staleSegments({
      files: [...files("480p", 0, 3), "lss_2_720p_00000.ts", "notes.txt", "lss_1_720p_00000.ts.tmp"],
      playlists: new Map([["720p", playlist("720p", [50])]]),
      sessionId: "lss_1",
    });
    expect(stale).toEqual([]);
  });

  it("does nothing while the window has not slid past the margin", () => {
    const stale = staleSegments({
      files: files("source", 0, 6),
      playlists: new Map([["source", playlist("source", [2, 3, 4, 5, 6])]]),
      sessionId: "lss_1",
    });
    expect(stale).toEqual([]);
  });
});
