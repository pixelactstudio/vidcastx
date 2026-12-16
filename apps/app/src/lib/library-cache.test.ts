import { describe, expect, it } from "vitest";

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

const listing = (): { folder: { id: string } | null; videos: Video[]; pinnedVideos: Video[] } => ({
  folder: { id: "fld_a" },
  videos: [video("vid_1"), video("vid_2")],
  pinnedVideos: [video("vid_3", true)],
});

describe("patchListedVideo (WEB-36)", () => {
  it("moves a pinned video to the pinned list and back", () => {
    const pinned = patchListedVideo(listing(), "vid_2", { pinned: true });
    expect(pinned.videos.map((v) => v.id)).toEqual(["vid_1"]);
    expect(pinned.pinnedVideos.map((v) => v.id)).toEqual(["vid_2", "vid_3"]);
    expect(pinned.pinnedVideos[0]?.pinned).toBe(true);

    const unpinned = patchListedVideo(pinned, "vid_3", { pinned: false });
    expect(unpinned.videos.map((v) => v.id)).toEqual(["vid_3", "vid_1"]);
  });

  it("changes visibility in place", () => {
    const next = patchListedVideo(listing(), "vid_1", { visibility: "public" });
    expect(next.videos.map((v) => [v.id, v.visibility])).toEqual([
      ["vid_1", "public"],
      ["vid_2", "private"],
    ]);
  });

  it("drops a video moved to another folder", () => {
    const next = patchListedVideo(listing(), "vid_3", { folderId: "fld_b" });
    expect(next.pinnedVideos).toEqual([]);
    expect(next.videos).toHaveLength(2);
  });

  it("leaves a listing without the video alone", () => {
    const original = listing();
    expect(patchListedVideo(original, "vid_9", { pinned: true })).toBe(original);
  });

  it("treats the root listing as folder null", () => {
    const root = { ...listing(), folder: null, videos: [{ ...video("vid_1"), folderId: null }] };
    expect(patchListedVideo(root, "vid_1", { visibility: "public" }).videos).toHaveLength(1);
    expect(patchListedVideo(root, "vid_1", { folderId: "fld_a" }).videos).toHaveLength(0);
  });
});
