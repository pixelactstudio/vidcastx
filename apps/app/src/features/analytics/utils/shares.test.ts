import { expect, test } from "vitest";

import { topShares } from "./shares";

const row = (label: string, views: number) => ({ label, views });

test("sorts the parts and keeps Other last", () => {
  expect(topShares([row("Other", 50), row("TV", 30), row("Phone", 20)])).toEqual([
    { label: "TV", views: 30, share: 0.3 },
    { label: "Phone", views: 20, share: 0.2 },
    { label: "Other", views: 50, share: 0.5 },
  ]);
});

test("adds up the small ones past four", () => {
  const rows = [row("a", 1), row("b", 9), row("c", 2), row("d", 8), row("e", 3), row("f", 7)];
  expect(topShares(rows).map(({ label, views }) => [label, views])).toEqual([
    ["b", 9],
    ["d", 8],
    ["f", 7],
    ["e", 3],
    ["Other", 3],
  ]);
});

test("shows five parts as they are, and nothing for no views", () => {
  expect(topShares(["a", "b", "c", "d", "e"].map((label) => row(label, 1)))).toHaveLength(5);
  expect(topShares([])).toEqual([]);
});
