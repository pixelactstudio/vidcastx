import { describe, expect, it } from "vitest";

import { pipelineOf } from "./pipeline";

describe("pipelineOf", () => {
  it("puts running and failed videos before finished ones, and leaves drafts out", () => {
    const videos = (["ready", "draft", "queued", "failed", "processing", "ready"] as const).map((status, id) => ({
      id,
      status,
    }));
    expect(pipelineOf(videos, 4).map((video) => video.id)).toEqual([4, 3, 2, 0]);
  });
});
