import { describe, expect, it } from "vitest";

import { buildShareLinks } from "./share-links";

describe("buildShareLinks", () => {
  it("builds the watch link, embed link and iframe", () => {
    const links = buildShareLinks("https://app.example.com", "pb_abc123");
    expect(links.watchUrl).toBe("https://app.example.com/v/pb_abc123");
    expect(links.embedUrl).toBe("https://app.example.com/embed/pb_abc123");
    expect(links.iframe).toBe(
      '<iframe src="https://app.example.com/embed/pb_abc123" width="640" height="360" frameborder="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>',
    );
  });

  it("ignores trailing slashes on the app URL", () => {
    expect(buildShareLinks("http://localhost:4000/", "pb_x").watchUrl).toBe("http://localhost:4000/v/pb_x");
  });
});
