import { describe, expect, it } from "vitest";

import { skinMarkup } from "./skin-markup";

const video = skinMarkup(false);
const live = skinMarkup(true);

/** The keys of the skin's hotkeys that run `action`. */
function keysFor(markup: string, action: string): (string | undefined)[] {
  return [...markup.matchAll(/<media-hotkey keys="([^"]+)" action="([^"]+)"/g)]
    .filter((match) => match[2] === action)
    .map((match) => match[1]);
}

describe("skinMarkup", () => {
  it("gives a video a timeline, its time and the skip buttons", () => {
    expect(video).toContain('<media-time-slider class="timeline" label="Seek">');
    expect(video).toContain('<media-time type="duration">');
    expect(video.match(/<media-seek-button/g)).toHaveLength(2);
    expect(video).not.toContain("<media-live-button");
  });

  it("has a sign to show over a file that has no picture", () => {
    expect(video).toContain('class="sound-only chip" aria-hidden="true"');
  });

  it("gives a live stream a live button and the DVR bar's place instead", () => {
    expect(live).toContain("<media-live-button");
    expect(live).toContain('<slot name="dvr">');
    expect(live).not.toContain("<media-time-slider");
    expect(live).not.toContain("<media-seek-button");
    expect(live).not.toContain("chapter-button");
  });

  it.each([
    ["video", video],
    ["live stream", live],
  ])("has the parts the player drives, for a %s", (_kind, markup) => {
    expect(markup).toContain("<vidcastx-menu>");
    expect(markup).toContain('class="menu-shield" hidden');
    expect(markup).toMatch(
      /class="control settings" aria-label="Settings" aria-haspopup="menu" aria-expanded="false" hidden/,
    );
    expect(keysFor(markup, "togglePaused")).toEqual(["Space", "k"]);
    expect(keysFor(markup, "seekStep")).toEqual(["ArrowRight", "ArrowLeft", "l", "j"]);
    expect(keysFor(markup, "toggleFullscreen")).toEqual(["f"]);
    expect(keysFor(markup, "toggleSubtitles")).toEqual(["c"]);
  });

  it("hides every icon from assistive technology", () => {
    const icons = video.match(/<svg[^>]*>/g) ?? [];
    expect(icons.length).toBeGreaterThan(0);
    expect(icons.every((icon) => icon.includes('aria-hidden="true"'))).toBe(true);
  });
});
