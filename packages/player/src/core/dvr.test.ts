import { describe, expect, it } from "vitest";

import { dvrBar, formatBehindLive, LIVE_EDGE_SECONDS, seekWindow } from "./dvr";

describe("seekWindow", () => {
  it("spans the seekable ranges from the oldest start to the newest end", () => {
    expect(
      seekWindow([
        [120, 300],
        [310, 1920],
      ]),
    ).toEqual({ start: 120, end: 1920 });
  });

  it("is null while nothing is seekable", () => {
    expect(seekWindow([])).toBeNull();
    expect(seekWindow([[50, 50]])).toBeNull();
    expect(seekWindow([[0, Number.POSITIVE_INFINITY]])).toBeNull();
    expect(seekWindow([[Number.NaN, 10]])).toBeNull();
  });
});

describe("dvrBar", () => {
  const window = { start: 600, end: 2400 };

  it("is null without DVR, a seekable window or a playhead", () => {
    expect(dvrBar(0, window, 2400)).toBeNull();
    expect(dvrBar(1800, null, 2400)).toBeNull();
    expect(dvrBar(1800, window, Number.NaN)).toBeNull();
  });

  it("places a viewer watching 90 s behind live", () => {
    expect(dvrBar(1800, window, 2310)).toEqual({ start: 600, end: 2400, position: 2310, behind: 90, atLive: false });
  });

  it("counts the last few seconds as live, like the live button", () => {
    expect(LIVE_EDGE_SECONDS).toBe(5);
    expect(dvrBar(1800, window, 2395)?.atLive).toBe(true);
    expect(dvrBar(1800, window, 2394)?.atLive).toBe(false);
  });

  it("holds a playhead outside the window at its edges", () => {
    expect(dvrBar(1800, window, 100)).toMatchObject({ position: 600, behind: 1800 });
    expect(dvrBar(1800, window, 2500)).toMatchObject({ position: 2400, behind: 0, atLive: true });
  });
});

describe("formatBehindLive", () => {
  it("says LIVE at the live edge and how far behind otherwise", () => {
    expect(formatBehindLive({ behind: 2, atLive: true })).toBe("LIVE");
    expect(formatBehindLive({ behind: 65, atLive: false })).toBe("-1:05");
    expect(formatBehindLive({ behind: 3723, atLive: false })).toBe("-1:02:03");
  });
});
