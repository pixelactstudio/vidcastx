import { buildWebVtt, formatVttTimestamp } from "@server/ai/vtt";
import { describe, expect, it } from "bun:test";

describe("formatVttTimestamp", () => {
  it("formats hours, minutes, seconds and milliseconds", () => {
    expect(formatVttTimestamp(0)).toBe("00:00:00.000");
    expect(formatVttTimestamp(61.5)).toBe("00:01:01.500");
    expect(formatVttTimestamp(3723.004)).toBe("01:02:03.004");
  });

  it("clamps negative times to zero", () => {
    expect(formatVttTimestamp(-2)).toBe("00:00:00.000");
  });
});

describe("buildWebVtt", () => {
  it("writes a header and one numbered cue per segment", () => {
    const vtt = buildWebVtt([
      { start: 0, end: 2.5, text: " Hello there. " },
      { start: 2.5, end: 5, text: "General Kenobi!" },
    ]);

    expect(vtt).toBe(
      [
        "WEBVTT",
        "",
        "1",
        "00:00:00.000 --> 00:00:02.500",
        "Hello there.",
        "",
        "2",
        "00:00:02.500 --> 00:00:05.000",
        "General Kenobi!",
        "",
      ].join("\n"),
    );
  });

  it("skips empty segments and never lets a cue end before it starts", () => {
    const vtt = buildWebVtt([
      { start: 1, end: 2, text: "   " },
      { start: 4, end: 3, text: "Late" },
    ]);

    expect(vtt).toBe(["WEBVTT", "", "1", "00:00:04.000 --> 00:00:04.000", "Late", ""].join("\n"));
  });

  it("keeps cue text from closing the cue or starting a timing line", () => {
    const vtt = buildWebVtt([{ start: 0, end: 1, text: "a --> b\n\nc <i>" }]);

    expect(vtt).toContain("a --&gt; b\nc &lt;i&gt;");
  });

  it("is just the header for an empty transcript", () => {
    expect(buildWebVtt([])).toBe("WEBVTT\n");
  });
});
