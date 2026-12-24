import { describe, expect, it } from "vitest";

import { buildSubtitlePlaylist, buildVttSegment, formatVttTimestamp, mpegTsTimestamp } from "./webvtt";

describe("formatVttTimestamp", () => {
  it("formats hours, minutes, seconds and milliseconds", () => {
    expect(formatVttTimestamp(0)).toBe("00:00:00.000");
    expect(formatVttTimestamp(3723.4567)).toBe("01:02:03.457");
    expect(formatVttTimestamp(-1)).toBe("00:00:00.000");
  });
});

describe("mpegTsTimestamp", () => {
  it("counts a 90 kHz clock and wraps at 33 bits", () => {
    expect(mpegTsTimestamp(10)).toBe(900_000);
    expect(mpegTsTimestamp(2 ** 33 / 90_000 + 1)).toBe(90_000);
  });
});

describe("buildVttSegment", () => {
  it("maps cue time 0 to the chunk's start and clamps cues to the chunk", () => {
    const vtt = buildVttSegment(
      [
        { start: 0.5, end: 2.25, text: "Hello <world> & you" },
        { start: 4, end: 9, text: "runs past the end" },
        { start: 7, end: 8, text: "after the end" },
        { start: 1, end: 2, text: "  " },
      ],
      10,
      6,
    );
    expect(vtt).toBe(
      [
        "WEBVTT",
        "X-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000",
        "",
        "00:00:00.500 --> 00:00:02.250",
        "Hello &lt;world&gt; &amp; you",
        "",
        "00:00:04.000 --> 00:00:06.000",
        "runs past the end",
        "",
      ].join("\n"),
    );
  });

  it("is an empty segment without cues, and has no timestamp map without a start", () => {
    expect(buildVttSegment([], null, 6)).toBe("WEBVTT\n");
  });
});

describe("buildSubtitlePlaylist", () => {
  it("lists the window with each chunk's wall-clock time and discontinuities", () => {
    const at = Date.parse("2026-12-09T10:00:00.000Z");
    const playlist = buildSubtitlePlaylist(
      [
        { sequence: 4, duration: 6, uri: "a.vtt", programDateTime: at, discontinuity: true },
        { sequence: 5, duration: 4, uri: "b.vtt", programDateTime: null, discontinuity: false },
        { sequence: 6, duration: 6, uri: "c.vtt", programDateTime: at + 30_000, discontinuity: true },
      ],
      6,
    );
    expect(playlist).toBe(
      [
        "#EXTM3U",
        "#EXT-X-VERSION:3",
        "#EXT-X-TARGETDURATION:6",
        "#EXT-X-MEDIA-SEQUENCE:4",
        "#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:00.000Z",
        "#EXTINF:6.000,",
        "a.vtt",
        "#EXTINF:4.000,",
        "b.vtt",
        "#EXT-X-DISCONTINUITY",
        "#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:30.000Z",
        "#EXTINF:6.000,",
        "c.vtt",
        "",
      ].join("\n"),
    );
  });

  it("is a valid empty live playlist before the first chunk", () => {
    expect(buildSubtitlePlaylist([], 6)).toBe(
      "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:0\n",
    );
  });
});
