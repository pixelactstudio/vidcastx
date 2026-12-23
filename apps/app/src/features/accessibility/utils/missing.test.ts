import { describe, expect, test } from "vitest";

import { audioDescriptionLabel, missingText } from "./missing";

describe("missingText", () => {
  test("names what the video still needs", () => {
    expect(missingText({ captions: "reviewed", audioDescription: null })).toBe("Audio description");
    expect(missingText({ captions: "auto", audioDescription: null })).toBe("Captions to review, audio description");
    expect(missingText({ captions: "none", audioDescription: "not_needed" })).toBe("No captions");
  });
});

describe("audioDescriptionLabel", () => {
  test("says what the details of a video state", () => {
    expect(audioDescriptionLabel(null)).toBe("Not stated");
    expect(audioDescriptionLabel("included")).toBe("Included");
    expect(audioDescriptionLabel("not_needed")).toBe("Not needed");
  });
});
