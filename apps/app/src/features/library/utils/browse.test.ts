import { describe, expect, it } from "vitest";

import { FOLDER_ID_PATTERN, pinnedFirst } from "./browse";

describe("pinnedFirst", () => {
  it("puts pinned items ahead of the rest and keeps each group's order", () => {
    const pinned = [{ id: "p1", pinned: true }];
    const rest = [
      { id: "a", pinned: false },
      { id: "b", pinned: false },
    ];
    expect(pinnedFirst(pinned, rest).map((item) => item.id)).toEqual(["p1", "a", "b"]);
  });
});

describe("FOLDER_ID_PATTERN", () => {
  it("accepts folder ids and rejects other ids", () => {
    expect(FOLDER_ID_PATTERN.test("fld_abc123")).toBe(true);
    expect(FOLDER_ID_PATTERN.test("vid_abc123")).toBe(false);
    expect(FOLDER_ID_PATTERN.test("fld_")).toBe(false);
  });
});
