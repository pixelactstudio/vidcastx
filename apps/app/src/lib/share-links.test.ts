import { describe, expect, it } from "vitest";

import { buildPlayerSnippet, buildShareLinks, cssRatio, PLAYER_SCRIPT_URL, withToken } from "./share-links";

describe("buildShareLinks", () => {
  it("builds the watch link, embed link and iframe", () => {
    const links = buildShareLinks("https://app.example.com", "pb_abc123");
    expect(links.watchUrl).toBe("https://app.example.com/v/pb_abc123");
    expect(links.embedUrl).toBe("https://app.example.com/embed/pb_abc123");
    expect(links.iframe).toBe(
      '<iframe src="https://app.example.com/embed/pb_abc123" title="Video player" width="640" height="360" style="border:0" loading="lazy" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>',
    );
  });

  it("names the frame after the video, escaped, and offers a responsive frame in its shape (WEB-15)", () => {
    const links = buildShareLinks("https://app.example.com", "pb_abc123", {
      title: 'Q3 "all hands" <live>',
      aspectRatio: "9:16",
    });
    expect(links.iframe).toContain('title="Q3 &quot;all hands&quot; &lt;live&gt;"');
    expect(links.iframe).not.toContain("frameborder");
    expect(links.responsiveIframe).toContain('style="border:0;width:100%;height:auto;aspect-ratio:9 / 16"');
    expect(links.responsiveIframe).toContain('loading="lazy"');
  });

  it("falls back to 16:9 for a missing or odd ratio", () => {
    expect(cssRatio(null)).toBe("16 / 9");
    expect(cssRatio("wide")).toBe("16 / 9");
    expect(cssRatio("0:9")).toBe("16 / 9");
    expect(cssRatio("4:3")).toBe("4 / 3");
  });

  it("ignores trailing slashes on the app URL", () => {
    expect(buildShareLinks("http://localhost:4000/", "pb_x").watchUrl).toBe("http://localhost:4000/v/pb_x");
  });
});

describe("buildPlayerSnippet", () => {
  it("loads the player script and points the element at the API", () => {
    expect(buildPlayerSnippet("https://api.example.com", "pb_abc123")).toBe(
      `<script src="${PLAYER_SCRIPT_URL}"></script>\n` +
        '<vidcastx-player playback-id="pb_abc123" api-url="https://api.example.com"></vidcastx-player>',
    );
  });

  it("ignores trailing slashes on the API URL", () => {
    expect(buildPlayerSnippet("http://localhost:4001/", "pb_x")).toContain('api-url="http://localhost:4001"');
  });

  it("loads the CDN build of @vidcastx/player", () => {
    expect(PLAYER_SCRIPT_URL).toMatch(
      /^https:\/\/cdn\.jsdelivr\.net\/npm\/@vidcastx\/player@\d+\/dist\/cdn\/vidcastx-player\.js$/,
    );
  });
});

describe("withToken", () => {
  it("adds the token as a query parameter, encoded", () => {
    expect(withToken("https://app.example.test/v/pb_1", "a.b+c")).toBe("https://app.example.test/v/pb_1?token=a.b%2Bc");
  });
});
