import { describe, expect, it } from "vitest";

import type { ListedVideoPatch } from "#app/lib/library-cache";
import { patchListedVideo } from "#app/lib/library-cache";

interface Video {
  id: string;
  title: string;
  pinned: boolean;
  visibility: "private" | "public";
  folderId: string | null;
}

function video(id: string, pinned = false): Video {
  return { id, title: id, pinned, visibility: "private", folderId: "fld_a" };
}

interface Page {
  folder: { id: string } | null;
  videos: Video[];
  pinnedVideos: Video[];
}

const listing = (): Page => ({
  folder: { id: "fld_a" },
  videos: [video("vid_1"), video("vid_2")],
  pinnedVideos: [video("vid_3", true)],
});

/** Patches the first of two loaded pages, the shape the library's infinite query stores. */
function patched(page: Page, videoId: string, patch: ListedVideoPatch): Page {
  const later: Page = {
    ...page,
    videos: [{ ...video("vid_later"), folderId: page.folder?.id ?? null }],
    pinnedVideos: [],
  };
  const next = patchListedVideo({ pages: [page, later], pageParams: [null, "next"] }, videoId, patch);
  expect(next.pageParams).toEqual([null, "next"]);
  expect(next.pages[1]).toBe(later);
  const [first] = next.pages;
  if (!first) throw new Error("the first page is gone");
  return first;
}

describe("patchListedVideo (WEB-36)", () => {
  it("moves a pinned video to the pinned list and back", () => {
    const pinned = patched(listing(), "vid_2", { pinned: true });
    expect(pinned.videos.map((v) => v.id)).toEqual(["vid_1"]);
    expect(pinned.pinnedVideos.map((v) => v.id)).toEqual(["vid_2", "vid_3"]);
    expect(pinned.pinnedVideos[0]?.pinned).toBe(true);

    const unpinned = patched(pinned, "vid_3", { pinned: false });
    expect(unpinned.videos.map((v) => v.id)).toEqual(["vid_3", "vid_1"]);
  });

  it("changes visibility in place", () => {
    const next = patched(listing(), "vid_1", { visibility: "public" });
    expect(next.videos.map((v) => [v.id, v.visibility])).toEqual([
      ["vid_1", "public"],
      ["vid_2", "private"],
    ]);
  });

  it("drops a video moved to another folder", () => {
    const next = patched(listing(), "vid_3", { folderId: "fld_b" });
    expect(next.pinnedVideos).toEqual([]);
    expect(next.videos).toHaveLength(2);
  });

  it("leaves a listing without the video alone", () => {
    const original = listing();
    expect(patched(original, "vid_9", { pinned: true })).toBe(original);
  });

  it("changes a video on a later page", () => {
    const next = patchListedVideo(
      { pages: [listing(), { ...listing(), videos: [video("vid_8")], pinnedVideos: [] }], pageParams: [null, "next"] },
      "vid_8",
      { visibility: "public" },
    );
    expect(next.pages[1]?.videos[0]?.visibility).toBe("public");
  });

  it("treats the root listing as folder null", () => {
    const root = { ...listing(), folder: null, videos: [{ ...video("vid_1"), folderId: null }] };
    expect(patched(root, "vid_1", { visibility: "public" }).videos).toHaveLength(1);
    expect(patched(root, "vid_1", { folderId: "fld_a" }).videos).toHaveLength(0);
  });
});
