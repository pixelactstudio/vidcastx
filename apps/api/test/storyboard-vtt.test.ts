import { rewriteStoryboardSheets, storyboardSheetUris } from "@server/modules/v1/playback/storyboard";
import { describe, expect, it } from "vitest";

// What the transcoder writes: relative sheets with a media fragment per cue.
const STORED = `WEBVTT

00:00:00.000 --> 00:00:02.000
sheet-0.jpg#xywh=0,0,160,90

00:00:02.000 --> 00:00:04.000
sheet-0.jpg#xywh=160,0,160,90

00:03:18.000 --> 00:03:20.000
sheet-1.jpg#xywh=0,0,160,90
`;

describe("storyboardSheetUris", () => {
  it("lists each sheet once, in order of first use, without its fragment", () => {
    expect(storyboardSheetUris(STORED)).toEqual(["sheet-0.jpg", "sheet-1.jpg"]);
  });

  it("finds nothing in a file without cues", () => {
    expect(storyboardSheetUris("WEBVTT\n")).toEqual([]);
  });
});

describe("rewriteStoryboardSheets", () => {
  it("replaces each sheet and keeps its fragment, the timings and the layout", () => {
    const rewritten = rewriteStoryboardSheets(STORED, (uri) => `https://storage.test/${uri}?signed=1`);
    expect(rewritten).toBe(`WEBVTT

00:00:00.000 --> 00:00:02.000
https://storage.test/sheet-0.jpg?signed=1#xywh=0,0,160,90

00:00:02.000 --> 00:00:04.000
https://storage.test/sheet-0.jpg?signed=1#xywh=160,0,160,90

00:03:18.000 --> 00:03:20.000
https://storage.test/sheet-1.jpg?signed=1#xywh=0,0,160,90
`);
  });

  it("keeps a sheet the rewriter declines", () => {
    const rewritten = rewriteStoryboardSheets(STORED, (uri) => (uri === "sheet-1.jpg" ? null : "signed"));
    expect(rewritten).toContain("\nsigned#xywh=0,0,160,90\n");
    expect(rewritten).toContain("\nsheet-1.jpg#xywh=0,0,160,90\n");
  });

  it("handles CRLF line endings and cue identifiers", () => {
    const crlf = "WEBVTT\r\n\r\n1\r\n00:00:00.000 --> 00:00:02.000\r\nsheet-0.jpg#xywh=0,0,160,90\r\n";
    expect(storyboardSheetUris(crlf)).toEqual(["sheet-0.jpg"]);
    expect(rewriteStoryboardSheets(crlf, () => "u")).toBe(
      "WEBVTT\r\n\r\n1\r\n00:00:00.000 --> 00:00:02.000\r\nu#xywh=0,0,160,90\r\n",
    );
  });

  it("leaves the header and identifiers alone", () => {
    const rewritten = rewriteStoryboardSheets(STORED, () => "x");
    expect(rewritten.startsWith("WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n")).toBe(true);
  });
});
