import { describe, expect, it } from "vitest";

import type { SearchHit } from "#app/features/search/utils/search-results";
import { resultTarget, resultTimestamp } from "#app/features/search/utils/search-results";

const hit: SearchHit = {
  videoId: "vid_abc",
  title: "Launch keynote",
  playbackId: "pb_x",
  startSeconds: 83.7,
  endSeconds: 95,
  snippet: "we shipped it",
  score: 0.82,
};

describe("resultTarget", () => {
  it("opens the video at the whole second the match starts", () => {
    expect(resultTarget(hit)).toEqual({ videoId: "vid_abc", t: 83 });
  });

  it("opens title matches from the start", () => {
    expect(resultTarget({ ...hit, startSeconds: 0, snippet: null })).toEqual({ videoId: "vid_abc", t: undefined });
  });

  it("ignores a nonsense start", () => {
    expect(resultTarget({ ...hit, startSeconds: -3 }).t).toBeUndefined();
    expect(resultTarget({ ...hit, startSeconds: Number.NaN }).t).toBeUndefined();
  });
});

describe("resultTimestamp", () => {
  it("formats the moment of a transcript match", () => {
    expect(resultTimestamp(hit)).toBe("1:23");
    expect(resultTimestamp({ ...hit, startSeconds: 3723 })).toBe("1:02:03");
  });

  it("has none for a title match", () => {
    expect(resultTimestamp({ ...hit, startSeconds: 0, snippet: null })).toBeNull();
  });

  it("shows 0:00 for a transcript match at the very start", () => {
    expect(resultTimestamp({ ...hit, startSeconds: 0 })).toBe("0:00");
  });
});
