import { describe, expect, it } from "vitest";

import { appPlayerOptions, EmbedSearchSchema, playerOptionsFromSearch } from "./embed-options";

function options(search: Record<string, unknown>) {
  return playerOptionsFromSearch(EmbedSearchSchema.parse(search));
}

describe("embed and watch URL parameters (WEB-10, MKT-23)", () => {
  it("passes nothing when the link has no options", () => {
    expect(options({})).toEqual({});
  });

  it("reads switches as 1, true or 0, false", () => {
    expect(options({ autoplay: "1", muted: "true", loop: 1, controls: "0" })).toEqual({
      autoplay: true,
      muted: true,
      loop: true,
      controls: false,
    });
    expect(options({ autoplay: "false", controls: "1" })).toEqual({ autoplay: false, controls: true });
  });

  it("reads captions, colour, start and end", () => {
    expect(options({ captions: "pt-BR", color: "ff0066", start: "1m30s", end: "120" })).toEqual({
      captions: "pt-br",
      color: "#ff0066",
      startTime: 90,
      endTime: 120,
    });
    expect(options({ captions: "off" })).toEqual({ captions: "off" });
  });

  it("keeps t= as the start time, start= wins over it", () => {
    expect(options({ t: "45" })).toEqual({ startTime: 45 });
    expect(options({ t: "45", start: "10" })).toEqual({ startTime: 10 });
  });

  it("reads preload, quality, speed and tracking", () => {
    expect(options({ preload: "none", quality: "720p", speed: "1.25", dnt: "1" })).toEqual({
      preload: "none",
      maxResolution: 720,
      playbackRate: 1.25,
      noTracking: true,
    });
  });

  it("drops what it cannot use instead of failing the page", () => {
    expect(
      options({
        autoplay: "maybe",
        color: "red;x:y",
        end: "soon",
        preload: "all",
        quality: "hd",
        speed: "99",
        captions: "<x>",
      }),
    ).toEqual({});
  });

  it("ignores an end time before the start", () => {
    expect(options({ start: "60", end: "30" })).toEqual({ startTime: 60 });
  });
});

describe("appPlayerOptions", () => {
  it("maps the link's options onto the player's", () => {
    expect(
      appPlayerOptions(
        options({
          autoplay: "1",
          muted: "1",
          loop: "1",
          controls: "0",
          captions: "en",
          color: "f06",
          end: "30",
          dnt: "1",
        }),
      ),
    ).toEqual({
      autoplay: true,
      muted: true,
      loop: true,
      noControls: true,
      defaultCaptions: "en",
      accentColor: "#f06",
      endTime: 30,
      disableTracking: true,
      disableViewerId: true,
    });
    expect(appPlayerOptions(options({ controls: "1" }))).toEqual({});
  });
});
