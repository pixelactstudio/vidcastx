import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";

import { cardOf, metaOf, routeOf, writeSocialImages } from "./og-images.ts";

function page(image: string, title = "Uploads &amp; resumes", description = "Send files &quot;in parts&quot;.") {
  return [
    "<html><head>",
    `<meta property="og:title" content="${title}"/>`,
    `<meta name="description" content="${description}"/>`,
    `<meta property="og:description" content="${description}"/>`,
    `<meta property="og:image" content="${image}"/>`,
    '<meta charSet="utf8"/>',
    "</head></html>",
  ].join("");
}

describe("metaOf", () => {
  it("reads meta values by property or name, decoding entities", () => {
    const meta = metaOf(page("https://site.test/og/docs/image.png"));
    assert.equal(meta.get("og:title"), "Uploads & resumes");
    assert.equal(meta.get("description"), 'Send files "in parts".');
    assert.equal(meta.has("charSet"), false);
  });
});

describe("routeOf", () => {
  it("turns a built index.html into the path it serves", () => {
    assert.equal(routeOf("index.html"), "/");
    assert.equal(routeOf(path.join("docs", "video", "index.html")), "/docs/video");
  });
});

describe("cardOf", () => {
  it("draws a card for a page whose image is its own", () => {
    const card = cardOf("/docs/video", page("https://site.test/og/docs/video/image.png"));
    assert.deepEqual(card, {
      image: "/og/docs/video/image.png",
      title: "Uploads & resumes",
      description: 'Send files "in parts".',
      path: "/docs/video",
    });
  });

  it("skips a page that borrows another page's image, or has none", () => {
    assert.equal(
      cardOf("/docs/api-reference/videos/list", page("https://site.test/og/docs/api-reference/image.png")),
      null,
    );
    assert.equal(cardOf("/", "<html></html>"), null);
  });
});

describe("writeSocialImages", () => {
  let site = "";

  beforeAll(async () => {
    site = await mkdtemp(path.join(tmpdir(), "og-images-"));
    await mkdir(path.join(site, "docs", "video"), { recursive: true });
    await writeFile(path.join(site, "index.html"), page("https://site.test/og/docs/image.png"));
    await writeFile(path.join(site, "docs", "video", "index.html"), page("https://site.test/og/docs/video/image.png"));
  });

  afterAll(async () => {
    await rm(site, { recursive: true, force: true });
  });

  it("writes a PNG for every page that owns its image", async () => {
    assert.equal(await writeSocialImages(site), 1);
    const png = await readFile(path.join(site, "og", "docs", "video", "image.png"));
    assert.deepEqual([...png.subarray(1, 4)], [...Buffer.from("PNG")]);
  });
});
