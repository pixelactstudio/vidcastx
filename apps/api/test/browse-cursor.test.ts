import { decodeBrowseCursor, encodeBrowseCursor } from "@server/modules/v1/folders/browse-cursor";
import { describe, expect, it } from "vitest";

describe("the browse cursor", () => {
  it("round-trips every sort", () => {
    const cursors = [
      { sort: "newest", pinned: true, value: "2026-06-01 10:00:00.123456", id: "vid_a" },
      { sort: "oldest", pinned: false, value: "2026-06-01 10:00:00", id: "vid_b" },
      { sort: "name", pinned: false, value: "alpha talk", id: "vid_c" },
      { sort: "views", pinned: false, value: "42", id: "vid_d" },
      { sort: "duration", pinned: true, value: "-1", id: "vid_e" },
    ] as const;
    for (const cursor of cursors) {
      expect(decodeBrowseCursor(encodeBrowseCursor(cursor), cursor.sort)).toEqual(cursor);
    }
  });

  it("refuses garbage, another sort's cursor and values of the wrong shape", () => {
    expect(decodeBrowseCursor("nope", "newest")).toBeNull();
    const views = encodeBrowseCursor({ sort: "views", pinned: false, value: "3", id: "vid_a" });
    expect(decodeBrowseCursor(views, "name")).toBeNull();
    const forged = Buffer.from(JSON.stringify(["views", false, "1; drop", "vid_a"])).toString("base64url");
    expect(decodeBrowseCursor(forged, "views")).toBeNull();
    const notVideo = Buffer.from(JSON.stringify(["name", false, "a", "fld_a"])).toString("base64url");
    expect(decodeBrowseCursor(notVideo, "name")).toBeNull();
  });
});
