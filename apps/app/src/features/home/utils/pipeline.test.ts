import { describe, expect, it } from "vitest";

import { pipelineOf, pipelineStep } from "./pipeline";

describe("pipelineOf", () => {
  it("puts running and failed videos before finished ones, and leaves drafts out", () => {
    const videos = (["ready", "draft", "queued", "failed", "processing", "ready"] as const).map((status, id) => ({
      id,
      status,
    }));
    expect(pipelineOf(videos, 4).map((video) => video.id)).toEqual([4, 3, 2, 0]);
  });
});

describe("pipelineStep", () => {
  it("names the first rendition still being encoded", () => {
    const transcode = {
      renditions: [
        { name: "1080p", progress: 100 },
        { name: "480p", progress: 20 },
      ],
    };
    expect(pipelineStep({ status: "processing", transcode })).toBe("Transcoding · 480p");
    expect(pipelineStep({ status: "processing", transcode: null })).toBe("Transcoding");
    expect(pipelineStep({ status: "queued" })).toBe("Waiting for a transcoder");
  });
});
