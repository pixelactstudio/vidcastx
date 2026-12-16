import { describe, expect, it } from "vitest";

import { normalizeApiUrl, playbackEndpoints, withPlaybackToken } from "./playback-api";

describe("normalizeApiUrl", () => {
  it("drops trailing slashes, the query and the hash", () => {
    expect(normalizeApiUrl("https://api.example.com/")).toBe("https://api.example.com");
    expect(normalizeApiUrl(" https://api.example.com//?x=1#top ")).toBe("https://api.example.com");
  });

  it("keeps a path prefix", () => {
    expect(normalizeApiUrl("https://example.com/video-api/")).toBe("https://example.com/video-api");
  });

  it("refuses relative and non-http URLs", () => {
    expect(() => normalizeApiUrl("/api")).toThrow(TypeError);
    expect(() => normalizeApiUrl("javascript:alert(1)")).toThrow(/http\(s\)/);
  });
});

describe("withPlaybackToken", () => {
  const master = "http://localhost:4001/api/v1/playback/pb_abc/master.m3u8";

  it("leaves public URLs alone", () => {
    expect(withPlaybackToken(master, null)).toBe(master);
    expect(withPlaybackToken(master, undefined)).toBe(master);
    expect(withPlaybackToken(master, "")).toBe(master);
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

describe("playbackEndpoints", () => {
  it("builds the metadata and views routes of a public video", () => {
    expect(playbackEndpoints("https://api.example.com/", "pb_abc123")).toEqual({
      metadata: "https://api.example.com/api/v1/playback/pb_abc123",
      views: "https://api.example.com/api/v1/playback/pb_abc123/views",
    });
  });

  it("carries the token of a signed video on both routes", () => {
    expect(playbackEndpoints("http://localhost:4001", "pb_x", "header.payload.sig")).toEqual({
      metadata: "http://localhost:4001/api/v1/playback/pb_x?token=header.payload.sig",
      views: "http://localhost:4001/api/v1/playback/pb_x/views?token=header.payload.sig",
    });
  });

  it("refuses anything that is not a playback ID, so no other route can be reached", () => {
    expect(() => playbackEndpoints("https://api.example.com", "vid_abc")).toThrow(/not a playback ID/);
    expect(() => playbackEndpoints("https://api.example.com", "pb_abc/../../videos")).toThrow(TypeError);
    expect(() => playbackEndpoints("https://api.example.com", "")).toThrow(TypeError);
  });
});
