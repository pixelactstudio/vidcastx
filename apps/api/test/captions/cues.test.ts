import {
  checkCues,
  cuesFromWebVtt,
  formatCueTime,
  parseCueTime,
  spokenText,
  srtFromCues,
  webVttFromCues,
  webVttFromSrt,
} from "@server/captions/cues";
import { describe, expect, it } from "vitest";

const SRT = `1
00:00:01,000 --> 00:00:03,500
Hello there

2
00:00:04,000 --> 00:00:06,000
Second line
continues
`;

describe("cue times", () => {
  it("parse WebVTT and SRT timestamps", () => {
    expect(parseCueTime("00:01:02.500")).toBe(62.5);
    expect(parseCueTime("01:02,5")).toBe(62.5);
    expect(parseCueTime("1:00:00.000")).toBe(3600);
    expect(parseCueTime("nope")).toBeNull();
  });

  it("format both ways", () => {
    expect(formatCueTime(62.5)).toBe("00:01:02.500");
    expect(formatCueTime(3723.004, ",")).toBe("01:02:03,004");
  });
});

describe("cue editing", () => {
  it("sorts cues and refuses empty text or reversed times", () => {
    const checked = checkCues([
      { start: 5, end: 6, text: "b" },
      { start: 1, end: 2, text: "a" },
    ]);
    expect(checked.ok && checked.cues.map((cue) => cue.text)).toEqual(["a", "b"]);
    expect(checkCues([{ start: 2, end: 1, text: "x" }]).ok).toBe(false);
    expect(checkCues([{ start: 0, end: 1, text: "  " }]).ok).toBe(false);
    expect(checkCues([]).ok).toBe(false);
  });

  it("round-trips cues through WebVTT, keeping cue settings", () => {
    const cues = [
      { start: 1, end: 2.25, text: "One", settings: "line:90%" },
      { start: 3, end: 4, text: "Two\nlines" },
    ];
    expect(cuesFromWebVtt(webVttFromCues(cues))).toEqual(cues);
  });
});

describe("spokenText", () => {
  it("keeps the words and drops the markup", () => {
    expect(spokenText("<v Ada>Hello <i>there</i>\n  you")).toBe("Hello there you");
  });

  it("leaves no tag behind when tags are nested", () => {
    expect(spokenText("<<i>script>Hello")).toBe("script>Hello");
  });

  it("reads escapes once", () => {
    expect(spokenText("Salt &amp; pepper&nbsp;&lt;3 &amp;lt;")).toBe("Salt & pepper <3 &lt;");
  });
});

describe("SRT", () => {
  it("converts to WebVTT", () => {
    const converted = webVttFromSrt(SRT);
    expect(converted.ok).toBe(true);
    if (!converted.ok) return;
    expect(converted.cueCount).toBe(2);
    expect(cuesFromWebVtt(converted.vtt)).toEqual([
      { start: 1, end: 3.5, text: "Hello there" },
      { start: 4, end: 6, text: "Second line\ncontinues" },
    ]);
  });

  it("refuses files without timings", () => {
    expect(webVttFromSrt("just some text").ok).toBe(false);
  });

  it("exports cues numbered from 1 with comma timestamps", () => {
    expect(srtFromCues([{ start: 1, end: 2, text: "Hi" }])).toBe("1\n00:00:01,000 --> 00:00:02,000\nHi\n");
  });
});
