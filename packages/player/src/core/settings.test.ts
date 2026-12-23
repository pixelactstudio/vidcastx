import { describe, expect, it } from "vitest";

import type { SettingsState } from "./settings";
import { captionTracks, settingsFor, speedLabel } from "./settings";

const NOTHING: SettingsState = {
  textTracks: [],
  audioTracks: [],
  renditions: [],
  activeRendition: null,
  playbackRate: null,
};

const track = (id: string, kind: string, label: string, mode = "disabled") => ({
  id,
  kind,
  label,
  language: id,
  mode,
});
const rendition = (id: string, height: number, selected = false, bitrate?: number) => ({
  id,
  width: Math.round((height * 16) / 9),
  height,
  bitrate,
  selected,
});

describe("settingsFor", () => {
  it("offers nothing the media cannot change", () => {
    expect(settingsFor(NOTHING)).toEqual([]);
    expect(
      settingsFor({
        ...NOTHING,
        audioTracks: [{ id: "a", label: "Original", language: "en", enabled: true }],
        renditions: [rendition("0", 720)],
        textTracks: [track("chapters", "chapters", "")],
      }),
    ).toEqual([]);
  });

  it("lists captions with Off first, chapters and thumbnails left out", () => {
    const [captions] = settingsFor({
      ...NOTHING,
      textTracks: [
        track("en", "subtitles", "English", "showing"),
        track("thumbs", "metadata", "thumbnails", "hidden"),
        track("de", "captions", ""),
      ],
    });
    expect(captions?.value).toBe("English");
    expect(captions?.options.map((option) => [option.label, option.checked])).toEqual([
      ["Off", false],
      ["English", true],
      ["de", false],
    ]);
  });

  it("shows Off when no caption track shows, and tells captions from subtitles of one name", () => {
    const [captions] = settingsFor({
      ...NOTHING,
      textTracks: [track("s", "subtitles", "English"), track("c", "captions", "English")],
    });
    expect(captions?.value).toBe("Off");
    expect(captions?.options.map((option) => option.label)).toEqual(["Off", "English", "English (CC)"]);
  });

  it("lists audio tracks with the one playing", () => {
    const [audio] = settingsFor({
      ...NOTHING,
      audioTracks: [
        { id: "0", label: "English", language: "en", enabled: false },
        { id: "1", label: "German", language: "de", enabled: true },
      ],
    });
    expect(audio?.value).toBe("German");
  });

  it("lists sizes from the largest, with their names, and what Auto plays", () => {
    const renditions = [rendition("0", 480), rendition("1", 2160), rendition("2", 1080), rendition("3", 1440)];
    const [quality] = settingsFor({ ...NOTHING, renditions, activeRendition: renditions[2] ?? null });
    expect(quality?.value).toBe("Auto (1080p)");
    expect(quality?.options.map((option) => [option.label, option.hint, option.checked])).toEqual([
      ["Auto", "1080p", true],
      ["2160p", "4K", false],
      ["1440p", undefined, false],
      ["1080p", "HD", false],
      ["480p", undefined, false],
    ]);
  });

  it("shows the size picked by hand, and the bitrate when two share a size", () => {
    const [quality] = settingsFor({
      ...NOTHING,
      renditions: [rendition("0", 720, false, 1_500_000), rendition("1", 720, true, 3_000_000)],
    });
    expect(quality?.value).toBe("720p");
    expect(quality?.options.map((option) => option.hint)).toEqual([undefined, "3.0 Mbps", "1.5 Mbps"]);
  });

  it("offers the speeds, with a speed set from outside in its place", () => {
    const [normal] = settingsFor({ ...NOTHING, playbackRate: 1 });
    expect(normal?.value).toBe("Normal");
    expect(normal?.options.map((option) => option.label)).toEqual(["0.5×", "0.75×", "Normal", "1.25×", "1.5×", "2×"]);
    const [custom] = settingsFor({ ...NOTHING, playbackRate: 1.75 });
    expect(custom?.options.map((option) => option.label)).toContain("1.75×");
    expect(custom?.value).toBe("1.75×");
  });
});

describe("captionTracks", () => {
  it("keeps captions and subtitles only", () => {
    const tracks = [track("a", "captions", "A"), track("b", "chapters", "B"), track("c", "subtitles", "C")];
    expect(captionTracks(tracks).map((entry) => entry.id)).toEqual(["a", "c"]);
  });
});

describe("speedLabel", () => {
  it("names the normal speed", () => {
    expect(speedLabel(1)).toBe("Normal");
    expect(speedLabel(2)).toBe("2×");
  });
});
