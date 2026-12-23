import { describe, expect, test } from "vitest";

import { viewerThemeCss } from "./viewer-theme";

describe("viewerThemeCss", () => {
  test("puts black on a light accent and white on a dark one", () => {
    expect(viewerThemeCss("#FACC15", null)).toContain("--primary:#facc15;--primary-foreground:#000000");
    expect(viewerThemeCss("#0E7490", null)).toContain("--primary:#0e7490;--primary-foreground:#ffffff");
  });

  test("gives the buttons over the video the accent and the timeline the player colour", () => {
    const css = viewerThemeCss("#0e7490", "#22d3ee");
    expect(css).toContain("--org-player:#22d3ee");
    expect(css).toContain("vidcastx-player{--vidcastx-button-color:#0e7490}");
  });

  test("lets nothing but a hex colour into the page", () => {
    expect(viewerThemeCss("red;}body{display:none", "url(https://evil.example)")).toBe("");
    expect(viewerThemeCss(null, undefined)).toBe("");
  });
});
