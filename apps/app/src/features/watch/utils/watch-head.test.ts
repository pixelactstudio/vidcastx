import { describe, expect, it } from "vitest";

import type { PlaybackLoad } from "#app/features/watch/api/playback.functions";
import { watchHead } from "#app/features/watch/utils/watch-head";

function ready(overrides: Partial<Extract<PlaybackLoad, { ok: true }>["playback"]> = {}): PlaybackLoad {
  return {
    ok: true,
    playback: {
      playbackId: "pb_abc",
      title: "Launch keynote",
      description: "The whole story.",
      status: "ready",
      duration: 60,
      resolution: "1080p",
      aspectRatio: "16:9",
      posterUrl: "https://api.example.com/api/v1/playback/pb_abc/thumbnail.jpg",
      previewUrl: null,
      playbackUrl: "https://api.example.com/api/v1/playback/pb_abc/master.m3u8",
      createdAt: new Date("2026-01-01"),
      ...overrides,
    },
  };
}

const find = (meta: Record<string, string>[], key: string, value: string) =>
  meta.find((tag) => tag[key] === value)?.content;

describe("watchHead", () => {
  it("titles the page and uses the poster as the social image", () => {
    const { meta } = watchHead(ready());
    expect(meta[0]).toEqual({ title: "Launch keynote · VidcastX" });
    expect(find(meta, "property", "og:title")).toBe("Launch keynote");
    expect(find(meta, "property", "og:image")).toBe("https://api.example.com/api/v1/playback/pb_abc/thumbnail.jpg");
    expect(find(meta, "name", "twitter:card")).toBe("summary_large_image");
  });

  it("describes the video, falling back to its title", () => {
    expect(find(watchHead(ready()).meta, "property", "og:description")).toBe("The whole story.");
    expect(find(watchHead(ready({ description: null })).meta, "property", "og:description")).toBe(
      "Watch Launch keynote on VidcastX",
    );
  });

  it("shortens a long description", () => {
    const description = find(watchHead(ready({ description: "x".repeat(500) })).meta, "property", "og:description");
    expect(description).toHaveLength(200);
  });

  it("leaves out the image when there is no poster", () => {
    const { meta } = watchHead(ready({ posterUrl: null }));
    expect(find(meta, "property", "og:image")).toBeUndefined();
    expect(find(meta, "name", "twitter:card")).toBe("summary");
  });

  it("keeps unavailable videos out of search engines", () => {
    const { meta } = watchHead({ ok: false, failure: "not-found" });
    expect(meta[0]).toEqual({ title: "Video not found · VidcastX" });
    expect(find(meta, "name", "robots")).toBe("noindex");
  });
});
