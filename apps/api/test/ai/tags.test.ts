import { MAX_TAG_CHARS, MAX_TAGS, normalizeTags, parseTags } from "@server/ai/tags";
import { describe, expect, it } from "vitest";

describe("normalizeTags", () => {
  it("trims, single-spaces and drops duplicates ignoring case", () => {
    expect(normalizeTags(["  Video   editing ", "video editing", "HLS", "", "hls", "FFmpeg"])).toEqual([
      "Video editing",
      "HLS",
      "FFmpeg",
    ]);
  });

  it(`keeps at most ${String(MAX_TAGS)} tags of at most ${String(MAX_TAG_CHARS)} characters`, () => {
    const many = Array.from({ length: 15 }, (_, index) => `tag ${String(index)}`);
    expect(normalizeTags(many)).toHaveLength(MAX_TAGS);
    expect(normalizeTags(["x".repeat(60)])[0]).toHaveLength(MAX_TAG_CHARS);
  });
});

describe("parseTags", () => {
  it("reads the tags of a reply, or null for the wrong shape", () => {
    expect(parseTags({ tags: ["cameras", "Cameras", "lenses"] })).toEqual(["cameras", "lenses"]);
    expect(parseTags({ tags: "cameras" })).toBeNull();
    expect(parseTags(["cameras"])).toBeNull();
  });
});
