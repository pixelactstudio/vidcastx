import { describe, expect, it } from "vitest";

import { DEFAULT_REDIRECT, safeRedirectPath } from "#app/lib/redirect";

describe("safeRedirectPath", () => {
  it("keeps same-site paths with their query", () => {
    expect(safeRedirectPath("/videos/vid_1?t=5")).toBe("/videos/vid_1?t=5");
  });

  it("falls back when nothing is given", () => {
    expect(safeRedirectPath(undefined)).toBe(DEFAULT_REDIRECT);
    expect(safeRedirectPath("")).toBe(DEFAULT_REDIRECT);
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    String.raw`/\evil.example`,
    "javascript:alert(1)",
    "library",
    "/a\nb",
  ])("rejects %j", (value) => {
    expect(safeRedirectPath(value)).toBe(DEFAULT_REDIRECT);
  });
});
