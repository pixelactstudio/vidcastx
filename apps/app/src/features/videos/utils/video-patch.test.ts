import { describe, expect, it } from "vitest";

import { buildVideoPatch, detailsFromVideo } from "./video-patch";

const video = {
  title: "Launch",
  description: "First cut",
  visibility: "private" as const,
  externalId: null,
  passthrough: null,
};
const values = { ...detailsFromVideo(video) };

describe("detailsFromVideo", () => {
  it("turns missing text into empty strings", () => {
    expect(detailsFromVideo({ ...video, description: null })).toEqual({
      title: "Launch",
      description: "",
      visibility: "private",
      externalId: "",
      passthrough: "",
    });
  });

  it("keeps the developer fields", () => {
    expect(detailsFromVideo({ ...video, externalId: "post-9", passthrough: '{"a":1}' })).toMatchObject({
      externalId: "post-9",
      passthrough: '{"a":1}',
    });
  });
});

describe("buildVideoPatch", () => {
  it("is empty when nothing changed", () => {
    expect(buildVideoPatch(video, values)).toEqual({});
  });

  it("includes only what changed", () => {
    expect(buildVideoPatch(video, { ...values, title: "Launch v2", visibility: "public" })).toEqual({
      title: "Launch v2",
      visibility: "public",
    });
  });

  it("trims the title and description", () => {
    expect(buildVideoPatch(video, { ...values, title: "  Launch  ", description: " First cut " })).toEqual({});
  });

  it("sends null for a cleared description", () => {
    expect(buildVideoPatch(video, { ...values, description: "  " })).toEqual({ description: null });
  });

  it("does not patch a description that was and stays empty", () => {
    expect(buildVideoPatch({ ...video, description: null }, { ...values, description: "" })).toEqual({});
  });

  it("sets a trimmed external ID and the passthrough as typed", () => {
    expect(buildVideoPatch(video, { ...values, externalId: " post-9 ", passthrough: " raw " })).toEqual({
      externalId: "post-9",
      passthrough: " raw ",
    });
  });

  it("sends null to clear the developer fields", () => {
    expect(
      buildVideoPatch(
        { ...video, externalId: "post-9", passthrough: "x" },
        { ...values, externalId: "", passthrough: "" },
      ),
    ).toEqual({ externalId: null, passthrough: null });
  });
});
