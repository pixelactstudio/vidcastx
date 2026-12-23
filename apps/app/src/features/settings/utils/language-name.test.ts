import { describe, expect, it } from "vitest";

import { languageLabel, languageOptions } from "#app/features/settings/utils/language-name";

describe("languageLabel", () => {
  it("names a tag and keeps one it cannot read", () => {
    expect(languageLabel("de")).toBe("German");
    expect(languageLabel("not a tag")).toBe("not a tag");
  });
});

describe("languageOptions", () => {
  it("offers a chosen tag the list does not have, sorted by name", () => {
    const options = languageOptions(["gsw"]);
    expect(options.map((option) => option.tag)).toContain("gsw");
    expect(options.map((option) => option.label)).toEqual(
      options.map((option) => option.label).toSorted((a, b) => a.localeCompare(b)),
    );
  });
});
