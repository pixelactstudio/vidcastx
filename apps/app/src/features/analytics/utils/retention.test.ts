import { expect, test } from "vitest";

import { chapterMarkers, retentionPoints } from "./retention";

const CHAPTERS = [
  { start: 0, title: "Intro" },
  { start: 50, title: "Pricing" },
];

test("names each part by its time and chapter", () => {
  const points = retentionPoints(
    [
      { watching: 1, rewatched: 0 },
      { watching: 0.78, rewatched: 0.09 },
    ],
    100,
    CHAPTERS,
  );
  expect(points[0]).toMatchObject({ title: "0:00 · Intro", text: "100% watching", note: null });
  expect(points[1]).toMatchObject({
    title: "0:50 · Pricing",
    text: "78% watching",
    note: "Rewatched by 9% of viewers",
  });
});

test("marks chapter starts inside the video only", () => {
  expect(chapterMarkers([...CHAPTERS, { start: 120, title: "Late" }], 100)).toEqual([{ at: 0.5, label: "Pricing" }]);
});
