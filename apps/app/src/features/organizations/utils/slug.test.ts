import { describe, expect, it } from "vitest";

import { slugify, uniqueSlug } from "./slug";

describe("slugify", () => {
  it("lowercases and dashes", () => {
    expect(slugify("Pixelact Studio")).toBe("pixelact-studio");
  });

  it("strips accents and punctuation", () => {
    expect(slugify("  Café -- Dév!  ")).toBe("cafe-dev");
  });

  it("returns an empty string when nothing usable is left", () => {
    expect(slugify("!!!")).toBe("");
  });

  it("caps the length", () => {
    expect(slugify("a".repeat(100))).toHaveLength(40);
  });
});

describe("uniqueSlug", () => {
  it("appends a four-character suffix", () => {
    expect(uniqueSlug("My Org", () => 0.5)).toMatch(/^my-org-[\da-z]{4}$/);
  });

  it("works for names with no usable characters", () => {
    expect(uniqueSlug("???", () => 0)).toBe("org-0000");
  });
});
