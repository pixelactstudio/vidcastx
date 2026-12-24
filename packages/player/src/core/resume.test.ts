import { describe, expect, it } from "vitest";

import { pickResume, sourceKey } from "./resume";

const source = sourceKey("https://api.example.com", "pb_abc");

describe("pickResume (WEB-04)", () => {
  it("keeps the playhead of the video on show when only its token changed", () => {
    const current = { source, time: 1834.5, playing: true };
    expect(pickResume(null, source, current)).toBe(current);
  });

  it("prefers what a recovery saved", () => {
    const saved = { source, time: 7300, playing: true };
    expect(pickResume(saved, source, { source, time: 0, playing: false })).toBe(saved);
  });

  it("starts another video from its own start", () => {
    const other = sourceKey("https://api.example.com", "pb_other");
    expect(pickResume(null, other, { source, time: 50, playing: true })).toBeNull();
    expect(pickResume({ source, time: 50, playing: true }, other, null)).toBeNull();
    expect(pickResume(null, source, null)).toBeNull();
  });

  it("tells sources apart by API as well", () => {
    expect(sourceKey("https://a.example", "pb_1")).not.toBe(sourceKey("https://b.example", "pb_1"));
    expect(sourceKey(null, null)).toBe("|");
  });
});
