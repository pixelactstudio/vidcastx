import { expect, test } from "vitest";

import { chaptersProblem, sortedChapters } from "./chapters";

test("saves chapters in order with clean titles", () => {
  expect(
    sortedChapters([
      { start: 30, title: " Pricing " },
      { start: 0, title: "Intro" },
    ]),
  ).toEqual([
    { start: 0, title: "Intro" },
    { start: 30, title: "Pricing" },
  ]);
});

test("explains what blocks saving", () => {
  const intro = { start: 0, title: "Intro" };
  expect(chaptersProblem([intro], 60)).toBeNull();
  expect(chaptersProblem([], 60)).toBeNull();
  expect(chaptersProblem([{ start: 0, title: "" }], 60)).toBe("Give every chapter a title");
  expect(chaptersProblem([intro, { start: 0, title: "Again" }], 60)).toBe("Two chapters start at the same time");
  expect(chaptersProblem([intro, { start: 60, title: "Late" }], 60)).toBe('"Late" starts after the video ends');
});
