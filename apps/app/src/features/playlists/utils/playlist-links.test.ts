import { describe, expect, it } from "vitest";

import { playlistLinks } from "./playlist-links";

describe("playlistLinks", () => {
  it("builds the page, the embed and an iframe that escapes the title", () => {
    const links = playlistLinks("https://videos.example.com/", "plb_abc", 'Course "one" <intro>');
    expect(links.pageUrl).toBe("https://videos.example.com/p/plb_abc");
    expect(links.embedUrl).toBe("https://videos.example.com/embed/p/plb_abc");
    expect(links.iframe).toContain('src="https://videos.example.com/embed/p/plb_abc"');
    expect(links.iframe).toContain('title="Course &quot;one&quot; &lt;intro&gt;"');
  });
});
