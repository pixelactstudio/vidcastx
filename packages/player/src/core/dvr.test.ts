import { describe, expect, it } from "vitest";

import {
  dvrBar,
  dvrSeekPosition,
  formatBehindLive,
  HlsResume,
  hlsResumePosition,
  isAtLive,
  seekWindow,
  webrtcDvrBar,
  webrtcSeekBehind,
} from "./dvr";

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

  it("counts the last ten seconds as live while the player's live edge is unknown, like the live button", () => {
    expect(dvrBar(1800, window, 2390)?.atLive).toBe(true);
    expect(dvrBar(1800, window, 2389)?.atLive).toBe(false);
  });

  it("counts five seconds behind the player's live edge as live once it is known", () => {
    // hls.js plays live three 2 s segments behind the newest: its live edge starts at 2394.
    expect(dvrBar(1800, window, 2389, 2394)).toMatchObject({ behind: 11, atLive: true });
    expect(dvrBar(1800, window, 2388, 2394)?.atLive).toBe(false);
  });

  it("holds a playhead outside the window at its edges", () => {
    expect(dvrBar(1800, window, 100)).toMatchObject({ position: 600, behind: 1800, atLive: false });
    expect(dvrBar(1800, window, 2500)).toMatchObject({ position: 2400, behind: 0, atLive: true });
  });
});

describe("isAtLive", () => {
  it("follows the live edge when there is one, the end of the window otherwise", () => {
    expect(isAtLive(95, 100, 90)).toBe(true);
    expect(isAtLive(84, 100, 90)).toBe(false);
    expect(isAtLive(90, 100, Number.NaN)).toBe(true);
    expect(isAtLive(89, 100, Number.NaN)).toBe(false);
  });
});

describe("formatBehindLive", () => {
  it("says LIVE at the live edge and how far behind otherwise", () => {
    expect(formatBehindLive({ behind: 2, atLive: true })).toBe("LIVE");
    expect(formatBehindLive({ behind: 65, atLive: false })).toBe("-1:05");
    expect(formatBehindLive({ behind: 3723, atLive: false })).toBe("-1:02:03");
  });
});

describe("over WebRTC", () => {
  it("shows the whole DVR window with the viewer at live", () => {
    expect(webrtcDvrBar(120)).toEqual({ start: 0, end: 120, position: 120, behind: 0, atLive: true });
  });

  it("shows nothing for a stream without DVR", () => {
    expect(webrtcDvrBar(0)).toBeNull();
  });

  it("measures a pick against the live end, and keeps a pick near live on WebRTC", () => {
    expect(webrtcSeekBehind(120, 0)).toBe(120);
    expect(webrtcSeekBehind(120, 90)).toBe(30);
    expect(webrtcSeekBehind(120, 115)).toBe(0);
    expect(webrtcSeekBehind(120, 130)).toBe(0);
  });

  it("resumes HLS that far behind its live end, inside what the stream still serves", () => {
    const window = { start: 100, end: 160 };
    expect(hlsResumePosition(window, 30)).toBe(130);
    expect(hlsResumePosition(window, -5)).toBe(160);
  });

  it("resumes the oldest pick clear of the window's start, where hls.js would join at the live edge", () => {
    const window = { start: 100, end: 160 };
    // Home on the WebRTC bar: the whole DVR window back, more than the HLS window holds yet.
    expect(hlsResumePosition(window, 120)).toBe(104);
    expect(hlsResumePosition(window, 58)).toBe(104);
  });
});

describe("dvrSeekPosition", () => {
  it("keeps a seek inside the window and clear of its start", () => {
    const window = { start: 100, end: 160 };
    expect(dvrSeekPosition(window, 130)).toBe(130);
    expect(dvrSeekPosition(window, 100)).toBe(104);
    expect(dvrSeekPosition(window, 20)).toBe(104);
    expect(dvrSeekPosition(window, 200)).toBe(160);
  });

  it("lands at the end of a window shorter than the margin", () => {
    expect(dvrSeekPosition({ start: 100, end: 103 }, 100)).toBe(103);
  });
});

describe("HlsResume", () => {
  const window = { start: 0, end: 42 };

  it("waits for the HLS window, then seeks behind live, clear of the window's start", () => {
    const resume = new HlsResume(120);

    expect(resume.next(null, 0, false)).toEqual({ kind: "wait" });
    expect(resume.next(window, 0, false)).toEqual({ kind: "seek", to: 4 });
    expect(resume.target).toBe(4);
  });

  it("waits at the target while it loads, and is done once the media is ready there", () => {
    const resume = new HlsResume(30);
    expect(resume.next(window, 0, false)).toEqual({ kind: "seek", to: 12 });

    expect(resume.next(window, 12, false)).toEqual({ kind: "wait" });
    expect(resume.next({ start: 0, end: 44 }, 12.5, true)).toEqual({ kind: "done" });
  });

  it("seeks back when hls.js's start seek or the seek to live moves the playhead to the live edge first", () => {
    const resume = new HlsResume(30);
    expect(resume.next(window, 0, false)).toEqual({ kind: "seek", to: 12 });

    // The resume's seek came first; hls.js then makes its own start seek to the live edge.
    expect(resume.next(window, 36, true)).toEqual({ kind: "seek", to: 12 });
    // And the live support's seek to live on the first `play`.
    expect(resume.next(window, 38, true)).toEqual({ kind: "seek", to: 12 });
    expect(resume.next(window, 12, true)).toEqual({ kind: "done" });
  });

  it("gives up after three seeks rather than fight the playhead forever", () => {
    const resume = new HlsResume(30);
    resume.next(window, 0, false);
    resume.next(window, 36, true);
    resume.next(window, 36, true);

    expect(resume.next(window, 36, true)).toEqual({ kind: "done" });
  });
});
