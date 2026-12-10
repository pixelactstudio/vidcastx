import { describe, expect, it } from "vitest";

import { isPlaylistVisibility, playlistBody, PlaylistSchema } from "./playlist-schema";

describe("PlaylistSchema", () => {
  it("needs a title", () => {
    expect(PlaylistSchema.safeParse({ title: "  ", description: "", visibility: "private" }).success).toBe(false);
    expect(PlaylistSchema.safeParse({ title: "Onboarding", description: "", visibility: "public" }).success).toBe(true);
  });

  it("only knows public and private", () => {
    expect(isPlaylistVisibility("public")).toBe(true);
    expect(isPlaylistVisibility("unlisted")).toBe(false);
  });
});

describe("playlistBody", () => {
  it("trims, and sends an empty description as none", () => {
    expect(playlistBody({ title: " Course ", description: "  ", visibility: "private" })).toEqual({
      title: "Course",
      description: null,
      visibility: "private",
    });
    expect(playlistBody({ title: "Course", description: " Part one ", visibility: "public" }).description).toBe(
      "Part one",
    );
  });
});
