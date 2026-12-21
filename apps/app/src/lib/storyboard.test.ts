import { expect, test } from "vitest";

import { parseStoryboard } from "./storyboard";

test("reads each cue's sheet and rectangle", () => {
  const vtt = [
    "WEBVTT",
    "",
    "00:00:00.000 --> 00:00:05.000",
    "https://cdn.test/sheet-0.jpg?sig=a%23b#xywh=0,0,160,90",
    "",
    "00:01:05.500 --> 00:01:10.000",
    "https://cdn.test/sheet-0.jpg?sig=a%23b#xywh=160,90,160,90",
  ].join("\n");
  expect(parseStoryboard(vtt)).toEqual([
    { start: 0, url: "https://cdn.test/sheet-0.jpg?sig=a%23b", x: 0, y: 0, width: 160, height: 90 },
    { start: 65.5, url: "https://cdn.test/sheet-0.jpg?sig=a%23b", x: 160, y: 90, width: 160, height: 90 },
  ]);
  expect(parseStoryboard("WEBVTT\n")).toEqual([]);
});
