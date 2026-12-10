import {
  buildWebVttFromCues,
  byteLength,
  checkWebVtt,
  isLanguageTag,
  languageLabel,
  parseWebVttCues,
} from "@server/captions/webvtt";
import { describe, expect, it } from "vitest";

const VALID = `WEBVTT

1
00:00:00.000 --> 00:00:02.500
Hello there.

00:02.500 --> 00:05.000 align:start line:0
General Kenobi!
`;

describe("checkWebVtt", () => {
  it("accepts a file with hour and minute timestamps and cue settings, and counts its cues", () => {
    expect(checkWebVtt(VALID)).toEqual({ ok: true, vtt: VALID, cueCount: 2 });
  });

  it("drops a byte order mark and turns CRLF line endings into LF", () => {
    const result = checkWebVtt(`﻿WEBVTT - Studio tour\r\n\r\n00:00.000 --> 00:01.000\r\nHi\r\n`);

    expect(result).toEqual({ ok: true, vtt: "WEBVTT - Studio tour\n\n00:00.000 --> 00:01.000\nHi\n", cueCount: 1 });
  });

  it("refuses a file without the WEBVTT signature", () => {
    expect(checkWebVtt("1\n00:00:00,000 --> 00:00:01,000\nAn SRT file\n")).toEqual({
      ok: false,
      error: "Captions must be a WebVTT file starting with WEBVTT",
    });
    expect(checkWebVtt("WEBVTTX\n\n00:00.000 --> 00:01.000\nHi\n").ok).toBe(false);
  });

  it("refuses a file with no cues", () => {
    expect(checkWebVtt("WEBVTT\n\nNOTE nothing here\n")).toEqual({
      ok: false,
      error: "Captions must contain at least one cue",
    });
  });

  it("names the line of a malformed timing", () => {
    expect(checkWebVtt("WEBVTT\n\n00:00.000 --> 00:01.000\nHi\n\n00:01,000 --> 00:02,000\nComma\n")).toEqual({
      ok: false,
      error: "Invalid cue timing on line 6",
    });
  });

  it("refuses a cue that ends before it starts, or with seconds past 59", () => {
    expect(checkWebVtt("WEBVTT\n\n00:05.000 --> 00:01.000\nBackwards\n").ok).toBe(false);
    expect(checkWebVtt("WEBVTT\n\n00:60.000 --> 00:61.000\nNo such second\n").ok).toBe(false);
  });
});

describe("isLanguageTag", () => {
  it("accepts language tags with optional subtags", () => {
    for (const tag of ["en", "pt-BR", "zh-Hant", "und", "yue"]) expect(isLanguageTag(tag)).toBe(true);
  });

  it("refuses anything that could not name a track", () => {
    for (const tag of ["", "e", "EN", "english", "en_US", "en-", "../en", "en.vtt"])
      expect(isLanguageTag(tag)).toBe(false);
  });
});

describe("languageLabel", () => {
  it("names the language in English", () => {
    expect(languageLabel("en")).toBe("English");
    expect(languageLabel("de")).toBe("German");
  });

  it("calls an undetermined language plain captions", () => {
    expect(languageLabel("und")).toBe("Captions");
  });

  it("falls back to the tag when it is not a valid language", () => {
    expect(languageLabel("e")).toBe("e");
  });
});

describe("byteLength", () => {
  it("counts UTF-8 bytes, not characters", () => {
    expect(byteLength("abc")).toBe(3);
    expect(byteLength("é")).toBe(2);
  });
});

describe("parseWebVttCues", () => {
  it("keeps each timing line verbatim, cue settings included, and the text without identifiers", () => {
    expect(parseWebVttCues(VALID)).toEqual([
      { timing: "00:00:00.000 --> 00:00:02.500", text: "Hello there." },
      { timing: "00:02.500 --> 00:05.000 align:start line:0", text: "General Kenobi!" },
    ]);
  });

  it("skips the header, NOTE and STYLE blocks and cues without text, and keeps multi-line text", () => {
    const vtt = [
      "WEBVTT - Studio tour",
      "",
      "NOTE written by hand",
      "",
      "STYLE",
      "::cue { color: yellow }",
      "",
      "00:00.000 --> 00:01.000",
      "<i>First line</i>",
      "second line",
      "",
      "00:01.000 --> 00:02.000",
      "   ",
      "00:02.000 --> 00:03.000",
      "",
      "",
    ].join("\n");

    expect(parseWebVttCues(vtt)).toEqual([
      { timing: "00:00.000 --> 00:01.000", text: "<i>First line</i>\nsecond line" },
    ]);
  });
});

describe("buildWebVttFromCues", () => {
  it("numbers the cues and keeps their timing lines", () => {
    expect(
      buildWebVttFromCues([
        { timing: "00:00:00.000 --> 00:00:02.500", text: "Hola." },
        { timing: "00:02.500 --> 00:05.000 align:start", text: "¡General Kenobi!" },
      ]),
    ).toBe(
      "WEBVTT\n\n1\n00:00:00.000 --> 00:00:02.500\nHola.\n\n2\n00:02.500 --> 00:05.000 align:start\n¡General Kenobi!\n",
    );
  });

  it("keeps a model's text from ending a cue early or reading as a timing line", () => {
    const vtt = buildWebVttFromCues([{ timing: "00:00.000 --> 00:01.000", text: "a\n\n b --> c " }]);

    expect(vtt).toBe("WEBVTT\n\n1\n00:00.000 --> 00:01.000\na\nb -> c\n");
    expect(checkWebVtt(vtt)).toEqual({ ok: true, vtt, cueCount: 1 });
  });
});
