import { appUrl, watchUrl } from "@server/modules/mcp/watch-link";
import { describe, expect, it } from "vitest";

describe("watchUrl", () => {
  it("links to the watch page of the playback ID", () => {
    expect(watchUrl("https://video.example.com", "pb_abc", { atSeconds: 0 })).toBe(
      "https://video.example.com/v/pb_abc",
    );
  });

  it("starts at the whole second given", () => {
    expect(watchUrl("https://video.example.com", "pb_abc", { atSeconds: 42.9 })).toBe(
      "https://video.example.com/v/pb_abc?t=42",
    );
  });

  it("carries the token of a private video", () => {
    expect(watchUrl("https://video.example.com", "pb_abc", { atSeconds: 90, token: "a.b.c" })).toBe(
      "https://video.example.com/v/pb_abc?t=90&token=a.b.c",
    );
  });

  it("escapes the playback ID", () => {
    expect(watchUrl("https://video.example.com", "pb/../x", { atSeconds: 0 })).toBe(
      "https://video.example.com/v/pb%2F..%2Fx",
    );
  });
});

describe("appUrl", () => {
  it("falls back to the first trusted origin when APP_URL is unset", () => {
    // test/setup/env.ts leaves APP_URL empty and trusts http://localhost:4000.
    expect(appUrl()).toBe("http://localhost:4000");
  });
});
