import { describe, expect, it } from "vitest";

import { fatalErrorAction, selectPlayerEngine, withPlaybackToken } from "./playback-source";

describe("selectPlayerEngine", () => {
  it("prefers hls.js wherever Media Source Extensions work, even when the browser claims native HLS", () => {
    // Chrome now answers canPlayType("application/vnd.apple.mpegurl"), but its own player fails on our streams.
    expect(selectPlayerEngine({ nativeHls: true, hlsJsSupported: true })).toBe("hlsjs");
    expect(selectPlayerEngine({ nativeHls: false, hlsJsSupported: true })).toBe("hlsjs");
  });

  it("falls back to the browser's own HLS player without Media Source Extensions (iOS)", () => {
    expect(selectPlayerEngine({ nativeHls: true, hlsJsSupported: false })).toBe("native");
  });

  it("reports when neither works", () => {
    expect(selectPlayerEngine({ nativeHls: false, hlsJsSupported: false })).toBe("unsupported");
  });
});

describe("withPlaybackToken", () => {
  const master = "http://localhost:4001/api/v1/playback/pb_abc/master.m3u8";

  it("leaves public URLs alone", () => {
    expect(withPlaybackToken(master, null)).toBe(master);
  });

  it("adds the token as a query parameter", () => {
    expect(withPlaybackToken(master, "a.b.c")).toBe(`${master}?token=a.b.c`);
  });

  it("replaces a token that is already there and keeps other parameters", () => {
    expect(withPlaybackToken(`${master}?token=old&x=1`, "new")).toBe(`${master}?token=new&x=1`);
  });

  it("encodes the token", () => {
    expect(withPlaybackToken(master, "a b&c")).toBe(`${master}?token=a+b%26c`);
  });
});

describe("fatalErrorAction", () => {
  it("retries network errors a few times, then gives up", () => {
    expect(fatalErrorAction("networkError", { network: 0, media: 0 })).toBe("retry-load");
    expect(fatalErrorAction("networkError", { network: 2, media: 0 })).toBe("retry-load");
    expect(fatalErrorAction("networkError", { network: 3, media: 0 })).toBe("fail");
  });

  it("recovers a media error once", () => {
    expect(fatalErrorAction("mediaError", { network: 0, media: 0 })).toBe("recover-media");
    expect(fatalErrorAction("mediaError", { network: 0, media: 1 })).toBe("fail");
  });

  it("fails on anything else", () => {
    expect(fatalErrorAction("otherError", { network: 0, media: 0 })).toBe("fail");
  });
});
