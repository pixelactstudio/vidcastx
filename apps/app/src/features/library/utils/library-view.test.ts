import { describe, expect, it } from "vitest";

import { accessQuery, createdAfterFor, matchesQuery, pageRangeLabel, sortFolders } from "./library-view";

function names(sorted: { name: string }[]) {
  return sorted.map((item) => item.name);
}

describe("sortFolders", () => {
  it("orders by name, whatever the case and with numbers as numbers, pinned first", () => {
    const folders = [
      { name: "Room 10", pinned: false },
      { name: "archive", pinned: false },
      { name: "Sales", pinned: true },
      { name: "Room 9", pinned: false },
    ];
    expect(names(sortFolders(folders))).toEqual(["Sales", "archive", "Room 9", "Room 10"]);
  });
});

describe("matchesQuery", () => {
  it("matches part of the text, ignoring case", () => {
    expect(matchesQuery("Quarterly All-Hands", "all-h")).toBe(true);
    expect(matchesQuery("Quarterly All-Hands", "weekly")).toBe(false);
  });

  it("matches everything for a blank query", () => {
    expect(matchesQuery("Anything", "  ")).toBe(true);
  });
});

describe("createdAfterFor", () => {
  const now = Date.parse("2026-12-10T12:34:56.789Z");

  it("leaves the bound out for any time", () => {
    expect(createdAfterFor("any", now)).toBeUndefined();
  });

  it("counts back from the start of the current minute", () => {
    expect(createdAfterFor("24h", now)).toBe("2026-12-09T12:34:00.000Z");
    expect(createdAfterFor("7d", now)).toBe("2026-12-03T12:34:00.000Z");
    expect(createdAfterFor("30d", now)).toBe("2026-11-10T12:34:00.000Z");
  });

  it("stays the same within a minute", () => {
    expect(createdAfterFor("7d", now + 2000)).toBe(createdAfterFor("7d", now));
  });
});

describe("pageRangeLabel", () => {
  it("names the first and last item of the page", () => {
    expect(pageRangeLabel(1, 20, 134)).toBe("1–20 of 134");
    expect(pageRangeLabel(7, 20, 134)).toBe("121–134 of 134");
  });

  it("handles an empty list and large numbers", () => {
    expect(pageRangeLabel(1, 20, 0)).toBe("0 of 0");
    expect(pageRangeLabel(2, 50, 1200)).toBe("51–100 of 1,200");
  });
});

describe("accessQuery", () => {
  it("asks for the videos whose audio description nobody has stated", () => {
    expect(accessQuery("no-audio-description")).toEqual({ audioDescription: "not_stated" });
  });
});
