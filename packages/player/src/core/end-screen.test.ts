import { describe, expect, it } from "vitest";

import { endScreen } from "./end-screen";

const base = { live: false, loop: false, enabled: true, nextPlaybackId: null, nextTitle: null };

describe("endScreen (WEB-37)", () => {
  it("shows Replay alone with end-screen", () => {
    expect(endScreen(base)).toEqual({ next: null });
  });

  it("adds the next video, with a default title", () => {
    expect(endScreen({ ...base, nextPlaybackId: "pb_next1", nextTitle: " Part 2 " })).toEqual({
      next: { playbackId: "pb_next1", title: "Part 2" },
    });
    expect(endScreen({ ...base, enabled: false, nextPlaybackId: "pb_next1" })).toEqual({
      next: { playbackId: "pb_next1", title: "Next video" },
    });
  });

  it("ignores a malformed next playback ID", () => {
    expect(endScreen({ ...base, nextPlaybackId: "javascript:alert(1)" })).toEqual({ next: null });
    expect(endScreen({ ...base, enabled: false, nextPlaybackId: "pb_" })).toBeNull();
  });

  it("shows nothing without the options, for live streams and looping videos", () => {
    expect(endScreen({ ...base, enabled: false })).toBeNull();
    expect(endScreen({ ...base, live: true, nextPlaybackId: "pb_next1" })).toBeNull();
    expect(endScreen({ ...base, loop: true })).toBeNull();
  });
});
