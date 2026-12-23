import { describe, expect, it } from "vitest";

import { countLabel, FOLDER_ID_PATTERN, folderCounts, folderDeleteMessage, pinnedFirst } from "./browse";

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

describe("countLabel", () => {
  it("uses the singular for one and the plural otherwise", () => {
    expect(countLabel(1, "video")).toBe("1 video");
    expect(countLabel(0, "folder")).toBe("0 folders");
    expect(countLabel(12, "video")).toBe("12 videos");
    expect(countLabel(1286, "video")).toBe("1,286 videos");
  });
});

describe("folderCounts", () => {
  it("counts the videos of every level, and names folders only when there are some", () => {
    expect(folderCounts({ totalVideoCount: 9, subfolderCount: 0 })).toBe("9 videos");
    expect(folderCounts({ totalVideoCount: 61, subfolderCount: 4 })).toBe("61 videos · 4 folders");
  });
});

describe("folderDeleteMessage", () => {
  it("says where the contents go", () => {
    expect(folderDeleteMessage({ videoCount: 18, subfolderCount: 0 }, "Exhibition films")).toBe(
      "Its 18 videos are kept and move to Exhibition films. No video is deleted.",
    );
    expect(folderDeleteMessage({ videoCount: 1, subfolderCount: 0 }, null)).toBe(
      "Its 1 video is kept and moves to the top of the library. No video is deleted.",
    );
    expect(folderDeleteMessage({ videoCount: 2, subfolderCount: 1 }, "Archive")).toBe(
      "Its 2 videos and 1 folder are kept and move to Archive. No video is deleted.",
    );
    expect(folderDeleteMessage({ videoCount: 0, subfolderCount: 0 }, null)).toBe("It is empty. No video is deleted.");
  });
});
