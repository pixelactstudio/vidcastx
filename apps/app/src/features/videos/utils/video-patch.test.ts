import { describe, expect, it } from "vitest";

import { buildVideoPatch, detailsFromVideo } from "./video-patch";

const video = { title: "Launch", description: "First cut", visibility: "private" as const };

describe("detailsFromVideo", () => {
  it("turns a missing description into an empty string", () => {
    expect(detailsFromVideo({ ...video, description: null })).toEqual({
      title: "Launch",
      description: "",
      visibility: "private",
    });
  });
});

describe("buildVideoPatch", () => {
  it("is empty when nothing changed", () => {
    expect(buildVideoPatch(video, detailsFromVideo(video))).toEqual({});
  });

  it("includes only what changed", () => {
    expect(buildVideoPatch(video, { title: "Launch v2", description: "First cut", visibility: "public" })).toEqual({
      title: "Launch v2",
      visibility: "public",
    });
  });

  it("trims the title and description", () => {
    expect(buildVideoPatch(video, { title: "  Launch  ", description: " First cut ", visibility: "private" })).toEqual(
      {},
    );
  });

  it("sends null for a cleared description", () => {
    expect(buildVideoPatch(video, { title: "Launch", description: "  ", visibility: "private" })).toEqual({
      description: null,
    });
  });

  it("does not patch a description that was and stays empty", () => {
    expect(
      buildVideoPatch({ ...video, description: null }, { title: "Launch", description: "", visibility: "private" }),
    ).toEqual({});
  });
});
