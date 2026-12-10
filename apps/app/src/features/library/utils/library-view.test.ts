import { describe, expect, it } from "vitest";

import { createdAfterFor, matchesQuery, matchesStatus, pageRangeLabel, sortFolders, sortVideos } from "./library-view";

const video = (
  title: string,
  overrides: Partial<{ createdAt: string; views: number; duration: number | null; pinned: boolean }> = {},
) => ({
  title,
  createdAt: "2026-12-01T10:00:00Z",
  views: 0,
  duration: 60,
  pinned: false,
  ...overrides,
});

function titles(sorted: { title: string }[]) {
  return sorted.map((item) => item.title);
}

function names(sorted: { name: string }[]) {
  return sorted.map((item) => item.name);
}

describe("sortVideos", () => {
  const videos = [
    video("b roll", { createdAt: "2026-12-02T10:00:00Z", views: 5, duration: 30 }),
    video("Alpha", { createdAt: "2026-12-03T10:00:00Z", views: 1, duration: null }),
    video("Clip 10", { createdAt: "2026-12-01T10:00:00Z", views: 9, duration: 600 }),
    video("Clip 9", { createdAt: "2026-11-30T10:00:00Z", views: 0, duration: 90 }),
  ];

  it("orders by date either way", () => {
    expect(titles(sortVideos(videos, "newest"))).toEqual(["Alpha", "b roll", "Clip 10", "Clip 9"]);
    expect(titles(sortVideos(videos, "oldest"))).toEqual(["Clip 9", "Clip 10", "b roll", "Alpha"]);
  });

  it("orders names the way people read them, ignoring case and with numbers in order", () => {
    expect(titles(sortVideos(videos, "name"))).toEqual(["Alpha", "b roll", "Clip 9", "Clip 10"]);
  });

  it("orders by views and by length, unknown lengths last", () => {
    expect(titles(sortVideos(videos, "views"))).toEqual(["Clip 10", "b roll", "Alpha", "Clip 9"]);
    expect(titles(sortVideos(videos, "duration"))).toEqual(["Clip 10", "Clip 9", "b roll", "Alpha"]);
  });

  it("keeps pinned videos on top whatever the order", () => {
    const pinned = [...videos, video("Zeta", { pinned: true, views: 0 })];
    expect(titles(sortVideos(pinned, "views"))[0]).toBe("Zeta");
  });

  it("does not change the list it was given", () => {
    const copy = [...videos];
    sortVideos(videos, "name");
    expect(videos).toEqual(copy);
  });
});

describe("sortFolders", () => {
  const folders = [
    { name: "Marketing", createdAt: "2026-12-01T10:00:00Z", pinned: false },
    { name: "archive", createdAt: "2026-12-03T10:00:00Z", pinned: false },
    { name: "Sales", createdAt: "2026-12-02T10:00:00Z", pinned: true },
  ];

  it("sorts by name for orders folders have no data for", () => {
    expect(names(sortFolders(folders, "views"))).toEqual(["Sales", "archive", "Marketing"]);
  });

  it("sorts by date, pinned first", () => {
    expect(names(sortFolders(folders, "newest"))).toEqual(["Sales", "archive", "Marketing"]);
    expect(names(sortFolders(folders, "oldest"))).toEqual(["Sales", "Marketing", "archive"]);
  });
});

describe("matchesStatus", () => {
  it("lets everything through for All", () => {
    expect(matchesStatus("draft", "all")).toBe(true);
  });

  it("groups every working status under In progress", () => {
    for (const status of ["uploaded", "queued", "dispatched", "processing"] as const) {
      expect(matchesStatus(status, "processing")).toBe(true);
    }
    expect(matchesStatus("ready", "processing")).toBe(false);
  });

  it("matches ready and failed exactly", () => {
    expect(matchesStatus("ready", "ready")).toBe(true);
    expect(matchesStatus("failed", "ready")).toBe(false);
    expect(matchesStatus("failed", "failed")).toBe(true);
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
