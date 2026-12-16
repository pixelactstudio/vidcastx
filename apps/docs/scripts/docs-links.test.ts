import assert from "node:assert/strict";
import { describe, it } from "vitest";

import { brokenLinks, extractLinks, headingAnchors, pageUrl, slugify } from "./docs-links.ts";

describe("pageUrl", () => {
  it("serves a page at its path without the extension", () => {
    assert.equal(pageUrl("concepts/playback.mdx"), "/docs/concepts/playback");
  });

  it("serves an index file at its folder", () => {
    assert.equal(pageUrl("index.mdx"), "/docs");
    assert.equal(pageUrl("contributing/index.mdx"), "/docs/contributing");
  });

  it("leaves a group folder in parentheses out of the URL", () => {
    assert.equal(pageUrl("(docs)/index.mdx"), "/docs");
    assert.equal(pageUrl("(docs)/video/uploads.mdx"), "/docs/video/uploads");
  });
});

describe("slugify", () => {
  it("lowercases, drops punctuation and joins words with hyphens", () => {
    assert.equal(slugify("Adaptive bitrate (ABR)"), "adaptive-bitrate-abr");
    assert.equal(slugify("1. Create a draft"), "1-create-a-draft");
    assert.equal(slugify("After `ready`"), "after-ready");
    assert.equal(slugify("Social sign-in (optional)"), "social-sign-in-optional");
  });

  it("uses the text of a link in a heading, not its address", () => {
    assert.equal(slugify("See [the guide](/docs/guide)"), "see-the-guide");
  });
});

describe("headingAnchors", () => {
  it("has one anchor per heading and numbers repeated headings", () => {
    const anchors = headingAnchors("# Title\n\n## Setup\n\ntext\n\n### Setup\n\n#### Setup\n");
    assert.deepEqual([...anchors], ["title", "setup", "setup-1", "setup-2"]);
  });

  it("honours an explicit id", () => {
    assert.deepEqual([...headingAnchors("## Install [#get-started]\n")], ["get-started"]);
  });

  it("ignores headings inside code fences", () => {
    assert.deepEqual([...headingAnchors("## Real\n\n```bash\n# a comment\n```\n")], ["real"]);
  });
});

describe("extractLinks", () => {
  it("finds markdown links and href attributes", () => {
    const source = 'See [one](/docs/a) and [two](/docs/b#c "Title").\n\n<Card title="X" href="/docs/d">x</Card>\n';
    assert.deepEqual(extractLinks(source), ["/docs/a", "/docs/b#c", "/docs/d"]);
  });

  it("skips links shown as code", () => {
    const source = "Write `[text](/docs/nope)` like this.\n\n```md\n[text](/docs/also-nope)\n```\n";
    assert.deepEqual(extractLinks(source), []);
  });
});

describe("brokenLinks", () => {
  const pages = [
    { file: "index.mdx", source: "# Home\n\n[Guide](/docs/guide) [Setup](/docs/guide#setup)\n" },
    { file: "guide.mdx", source: "# Guide\n\n## Setup\n\n[Home](/docs) [Deep](./deep) [Here](#setup)\n" },
    { file: "deep/index.mdx", source: "# Deep\n\n[Guide](./guide) [Site](https://example.com/missing)\n" },
  ];

  it("accepts links that resolve", () => {
    assert.deepEqual(brokenLinks(pages), []);
  });

  it("reports a page that does not exist", () => {
    const broken = brokenLinks([...pages, { file: "extra.mdx", source: "# Extra\n\n[Gone](/docs/gone)\n" }]);
    assert.deepEqual(broken, ["extra.mdx: /docs/gone (no such page)"]);
  });

  it("reports a heading that does not exist, in this page or another", () => {
    const broken = brokenLinks([
      { file: "a.mdx", source: "# A\n\n[B](/docs/b#missing) [Self](#nowhere) [Ok](/docs/b#there)\n" },
      { file: "b.mdx", source: "# B\n\n## There\n" },
    ]);
    assert.deepEqual(broken, ["a.mdx: /docs/b#missing (no such heading)", "a.mdx: #nowhere (no such heading)"]);
  });

  it("reports a path outside the docs", () => {
    const broken = brokenLinks([{ file: "a.mdx", source: "# A\n\n[Elsewhere](/pricing)\n" }]);
    assert.deepEqual(broken, ["a.mdx: /pricing (no such page)"]);
  });

  it("accepts an image or a link that points at a static file, and reports a missing one", () => {
    const source = "# A\n\n![Shot](/images/shot.webp) [Download](/files/clip.mp4) ![Gone](/images/gone.webp)\n";
    const broken = brokenLinks([{ file: "a.mdx", source }], [], ["/images/shot.webp", "/files/clip.mp4"]);
    assert.deepEqual(broken, ["a.mdx: /images/gone.webp (no such page)"]);
  });

  it("accepts a link to a generated page, without checking its headings", () => {
    const source = "# A\n\n[List](/docs/api-reference/videos/list-videos#response) [Gone](/docs/api-reference/gone)\n";
    const broken = brokenLinks([{ file: "a.mdx", source }], ["/docs/api-reference/videos/list-videos"]);
    assert.deepEqual(broken, ["a.mdx: /docs/api-reference/gone (no such page)"]);
  });

  it("resolves relative links the way a browser does from the page's URL", () => {
    const broken = brokenLinks([
      { file: "concepts/playback.mdx", source: "# Playback\n\n[Videos](./videos) [Guide](../guide)\n" },
      { file: "concepts/videos.mdx", source: "# Videos\n" },
      { file: "guide.mdx", source: "# Guide\n" },
    ]);
    assert.deepEqual(broken, []);
  });
});
