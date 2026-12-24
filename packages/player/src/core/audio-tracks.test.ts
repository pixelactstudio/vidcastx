import { describe, expect, it } from "vitest";

import { audioMenuLabels } from "./audio-tracks";

describe("audioMenuLabels", () => {
  it("offers nothing to pick with one rendition or none", () => {
    expect(audioMenuLabels([])).toEqual([]);
    expect(audioMenuLabels([{ name: "Original", lang: "en" }])).toEqual([]);
  });

  it("labels each rendition by its name, in order", () => {
    expect(
      audioMenuLabels([
        { name: "Original", lang: "en" },
        { name: "Español", lang: "es" },
        { name: "Audio description", lang: "en" },
      ]),
    ).toEqual(["Original", "Español", "Audio description"]);
  });

  it("falls back to the language, then the position", () => {
    expect(audioMenuLabels([{ name: "", lang: "fr" }, { name: " " }])).toEqual(["fr", "Track 2"]);
  });

  it("tells renditions with the same name apart by their language", () => {
    expect(
      audioMenuLabels([
        { name: "Commentary", lang: "en" },
        { name: "Commentary", lang: "de" },
      ]),
    ).toEqual(["Commentary (en)", "Commentary (de)"]);
  });
});
