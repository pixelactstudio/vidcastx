import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

import type { DocsPage } from "./docs-links.ts";
import { brokenLinks, extractLinks } from "./docs-links.ts";

const docsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../content/docs");

async function readPages(): Promise<DocsPage[]> {
  const files = await readdir(docsDirectory, { recursive: true });
  const mdx = files.filter((file) => file.endsWith(".mdx")).toSorted();
  return Promise.all(
    mdx.map(async (file) => ({ file, source: await readFile(path.join(docsDirectory, file), "utf8") })),
  );
}

describe("the committed documentation", () => {
  it("has a front page and pages to read", async () => {
    const pages = await readPages();
    assert.ok(pages.some((page) => page.file === "index.mdx"));
    assert.ok(pages.length > 10);
  });

  it("has no link to a page or heading that does not exist", async () => {
    const pages = await readPages();
    // Guard against checking nothing: the pages do link to each other.
    assert.ok(pages.flatMap((page) => extractLinks(page.source)).length > 20);
    assert.deepEqual(brokenLinks(pages), []);
  });

  it("lists in every sidebar file only pages and folders that exist", async () => {
    const files = await readdir(docsDirectory, { recursive: true });
    const sidebars = files.filter((file) => path.basename(file) === "meta.json");
    assert.ok(sidebars.length > 0);
    for (const sidebar of sidebars) {
      const meta: unknown = JSON.parse(await readFile(path.join(docsDirectory, sidebar), "utf8"));
      assert.ok(typeof meta === "object" && meta !== null && "pages" in meta && Array.isArray(meta.pages), sidebar);
      const folder = path.join(docsDirectory, path.dirname(sidebar));
      for (const entry of meta.pages.map(String)) {
        const exists = existsSync(path.join(folder, `${entry}.mdx`)) || existsSync(path.join(folder, entry));
        assert.ok(exists, `${sidebar} lists ${entry}, which does not exist`);
      }
    }
  });
});
