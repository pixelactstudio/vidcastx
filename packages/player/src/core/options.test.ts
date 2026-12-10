import { describe, expect, it } from "vitest";

import {
  crossedMilestones,
  levelCap,
  parseAccentColor,
  parseCaptionsPreference,
  parseMaxResolution,
  parsePlaybackRate,
  parsePreload,
  pickCaptionTrack,
  reachedEnd,
} from "./options";

describe("parseCaptionsPreference (WEB-10)", () => {
  it("reads a language, or off", () => {
    expect(parseCaptionsPreference("en")).toEqual({ kind: "language", language: "en" });
    expect(parseCaptionsPreference(" PT-br ")).toEqual({ kind: "language", language: "pt-br" });
    expect(parseCaptionsPreference("off")).toEqual({ kind: "off" });
    expect(parseCaptionsPreference("false")).toEqual({ kind: "off" });
  });

  it("leaves the stream's own default for nothing or junk", () => {
    expect(parseCaptionsPreference(null)).toEqual({ kind: "default" });
    expect(parseCaptionsPreference("")).toEqual({ kind: "default" });
    expect(parseCaptionsPreference("<script>")).toEqual({ kind: "default" });
  });
});

describe("pickCaptionTrack (WEB-10, CFGO-05)", () => {
  const tracks = [
    { kind: "subtitles", language: "en" },
    { kind: "subtitles", language: "pt-BR" },
    { kind: "metadata", language: "" },
    { kind: "captions", language: "de" },
  ];

  it("finds the asked language, exact or by its base", () => {
    expect(pickCaptionTrack(tracks, { kind: "language", language: "pt-br" })).toBe(1);
    expect(pickCaptionTrack(tracks, { kind: "language", language: "de" })).toBe(3);
    expect(pickCaptionTrack(tracks, { kind: "language", language: "pt" })).toBe(1);
    expect(pickCaptionTrack(tracks, { kind: "language", language: "en-gb" })).toBe(0);
  });

  it("shows nothing for off or a language the video lacks", () => {
    expect(pickCaptionTrack(tracks, { kind: "off" })).toBe(-1);
    expect(pickCaptionTrack(tracks, { kind: "language", language: "fr" })).toBe(-1);
  });

  it("leaves the choice to the stream by default", () => {
    expect(pickCaptionTrack(tracks, { kind: "default" })).toBeNull();
  });
});

describe("parseAccentColor (WEB-10)", () => {
  it("takes hex colours, with or without #", () => {
    expect(parseAccentColor("ff0066")).toBe("#ff0066");
    expect(parseAccentColor("#F06")).toBe("#f06");
    expect(parseAccentColor("#11223344")).toBe("#11223344");
  });

  it("refuses anything that could carry CSS", () => {
    expect(parseAccentColor("red;background:url(x)")).toBeNull();
    expect(parseAccentColor("12345")).toBeNull();
    expect(parseAccentColor(null)).toBeNull();
  });
});

describe("reachedEnd (WEB-10)", () => {
  it("stops at the end time once the playhead reaches it", () => {
    expect(reachedEnd(29.9, 30)).toBe(false);
    expect(reachedEnd(30, 30)).toBe(true);
    expect(reachedEnd(45, null)).toBe(false);
  });
});

describe("parsePreload (CFGO-07)", () => {
  it("takes the media element's values only", () => {
    expect(parsePreload("none")).toBe("none");
    expect(parsePreload("METADATA")).toBe("metadata");
    expect(parsePreload("auto")).toBe("auto");
    expect(parsePreload("eager")).toBeNull();
    expect(parsePreload(null)).toBeNull();
  });
});

describe("max resolution (CFGO-07)", () => {
  it("reads a height such as 720 or 720p", () => {
    expect(parseMaxResolution("720")).toBe(720);
    expect(parseMaxResolution("1080p")).toBe(1080);
    expect(parseMaxResolution("0")).toBeNull();
    expect(parseMaxResolution("hd")).toBeNull();
  });

  it("caps at the highest rendition that fits", () => {
    const heights = [240, 360, 720, 1080];
    expect(levelCap(heights, 720)).toBe(2);
    expect(levelCap(heights, 800)).toBe(2);
    expect(levelCap(heights, 4000)).toBe(-1);
    expect(levelCap(heights, null)).toBe(-1);
    // Smaller than the smallest rendition: the smallest one.
    expect(levelCap(heights, 144)).toBe(0);
  });
});

describe("parsePlaybackRate (CFGO-07)", () => {
  it("takes a sensible speed", () => {
    expect(parsePlaybackRate("1.5")).toBe(1.5);
    expect(parsePlaybackRate("0.25")).toBe(0.25);
    expect(parsePlaybackRate("0")).toBeNull();
    expect(parsePlaybackRate("17")).toBeNull();
    expect(parsePlaybackRate("fast")).toBeNull();
  });
});

describe("crossedMilestones (WEB-29)", () => {
  it("reports each quarter once as the playhead passes it", () => {
    const reached = new Set<number>();
    expect(crossedMilestones(reached, 10, 100)).toEqual([]);
    expect(crossedMilestones(reached, 26, 100)).toEqual([25]);
    expect(crossedMilestones(reached, 30, 100)).toEqual([]);
    // A seek past several quarters reports each of them.
    expect(crossedMilestones(reached, 80, 100)).toEqual([50, 75]);
    expect(crossedMilestones(reached, 100, 100)).toEqual([100]);
    expect(crossedMilestones(reached, 100, 100)).toEqual([]);
  });

  it("waits for a known, finite duration", () => {
    expect(crossedMilestones(new Set(), 10, Number.NaN)).toEqual([]);
    expect(crossedMilestones(new Set(), 10, Number.POSITIVE_INFINITY)).toEqual([]);
  });
});
