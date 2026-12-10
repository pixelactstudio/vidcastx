import { playbackSettings, playbackTokenTtl, presignSeconds } from "@server/modules/v1/playback/settings";
import { describe, expect, it } from "vitest";

const NOW = new Date("2026-12-10T12:00:00Z");
const inSeconds = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

describe("presignSeconds", () => {
  it("uses the segment lifetime for public videos", () => {
    expect(presignSeconds(undefined, NOW)).toBe(playbackSettings.segmentUrlTtlSeconds);
  });

  it("never outlives a signed video's token", () => {
    expect(presignSeconds({ token: "t", expiresAt: inSeconds(60) }, NOW)).toBe(60);
    expect(presignSeconds({ token: "t", expiresAt: inSeconds(99_999) }, NOW)).toBe(
      playbackSettings.segmentUrlTtlSeconds,
    );
    expect(presignSeconds({ token: "t", expiresAt: inSeconds(0) }, NOW)).toBe(1);
  });
});

describe("playbackTokenTtl", () => {
  it("defaults, honours and caps the requested lifetime", () => {
    expect(playbackTokenTtl(undefined)).toEqual({ ok: true, ttlSeconds: playbackSettings.tokenDefaultTtlSeconds });
    expect(playbackTokenTtl(120)).toEqual({ ok: true, ttlSeconds: 120 });
    expect(playbackTokenTtl(playbackSettings.tokenMaxTtlSeconds + 1).ok).toBe(false);
  });
});
