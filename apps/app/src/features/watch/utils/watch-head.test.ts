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
      storyboardUrl: null,
      createdAt: new Date("2026-01-01"),
      live: false,
      liveStatus: null,
      liveLatency: null,
      dvrWindowSeconds: null,
      lastSessionEndedAt: null,
      recordingPlaybackId: null,
      recordingToken: null,
      webrtcUrl: null,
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

  describe("link cards", () => {
    const APP = "https://vidcast.example.com";
    const card = { appUrl: APP, token: undefined };

    it("adds no card tags without a link", () => {
      const { meta, links } = watchHead(ready());
      expect(find(meta, "property", "og:video")).toBeUndefined();
      expect(find(meta, "name", "twitter:player")).toBeUndefined();
      expect(links).toEqual([]);
    });

    it("points to the oEmbed endpoint for the watch page", () => {
      const { links } = watchHead(ready(), card);
      expect(links).toEqual([
        {
          rel: "alternate",
          type: "application/json+oembed",
          href: "https://vidcast.example.com/oembed?url=https%3A%2F%2Fvidcast.example.com%2Fv%2Fpb_abc&format=json",
          title: "Launch keynote",
        },
      ]);
    });

    it("offers the embed page as an Open Graph video", () => {
      const { meta } = watchHead(ready(), card);
      expect(find(meta, "property", "og:video")).toBe("https://vidcast.example.com/embed/pb_abc");
      expect(find(meta, "property", "og:video:type")).toBe("text/html");
      expect(find(meta, "property", "og:video:width")).toBe("640");
      expect(find(meta, "property", "og:video:height")).toBe("360");
      expect(find(meta, "property", "og:image")).toBe("https://api.example.com/api/v1/playback/pb_abc/thumbnail.jpg");
    });

    it("turns the Twitter card into a player card", () => {
      const { meta } = watchHead(ready(), card);
      expect(find(meta, "name", "twitter:card")).toBe("player");
      expect(find(meta, "name", "twitter:player")).toBe("https://vidcast.example.com/embed/pb_abc");
      expect(find(meta, "name", "twitter:player:width")).toBe("640");
      expect(find(meta, "name", "twitter:player:height")).toBe("360");
    });

    it("sizes the player to the video's aspect ratio", () => {
      const { meta } = watchHead(ready({ aspectRatio: "9:16" }), card);
      expect(find(meta, "property", "og:video:width")).toBe("203");
      expect(find(meta, "name", "twitter:player:height")).toBe("360");
    });

    it("tolerates a trailing slash on the app URL", () => {
      const { meta } = watchHead(ready(), { appUrl: `${APP}/`, token: undefined });
      expect(find(meta, "property", "og:video")).toBe("https://vidcast.example.com/embed/pb_abc");
    });

    it("gives no card to a link that carries an access token", () => {
      const { meta, links } = watchHead(ready(), { appUrl: APP, token: "eyJ.signed.token" });
      expect(find(meta, "property", "og:video")).toBeUndefined();
      expect(find(meta, "name", "twitter:player")).toBeUndefined();
      expect(find(meta, "name", "twitter:card")).toBe("summary_large_image");
      expect(links).toEqual([]);
    });

    it("gives no card to an unavailable video", () => {
      const { meta, links } = watchHead({ ok: false, failure: "needs-token" }, card);
      expect(find(meta, "property", "og:video")).toBeUndefined();
      expect(links).toEqual([]);
    });
  });
});
