import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

import type { DocsPage } from "./docs-links.ts";
import { brokenLinks, extractLinks } from "./docs-links.ts";
import { apiPageUrls } from "./site-pages.ts";

const contentDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../content");
const docsDirectory = path.join(contentDirectory, "docs");
const publicDirectory = path.resolve(contentDirectory, "../public");

async function readPages(): Promise<DocsPage[]> {
  const files = await readdir(docsDirectory, { recursive: true });
  const mdx = files.filter((file) => file.endsWith(".mdx")).toSorted();
  return Promise.all(
    mdx.map(async (file) => ({ file, source: await readFile(path.join(docsDirectory, file), "utf8") })),
  );
}

/** The API reference's pages, which the site builds from the OpenAPI document instead of MDX files. */
async function generatedPages(): Promise<string[]> {
  const document: unknown = JSON.parse(await readFile(path.join(contentDirectory, "openapi.json"), "utf8"));
  return apiPageUrls(document);
}

/** The URLs of the files the site serves as they are, from `public/`: the screenshots, the favicon. */
async function staticFiles(): Promise<string[]> {
  const entries = await readdir(publicDirectory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map(
      (entry) =>
        `/${path.relative(publicDirectory, path.join(entry.parentPath, entry.name)).split(path.sep).join("/")}`,
    );
}

/** A sidebar entry that names no file: a separator, the rest marker, a link, or an exclusion. */
function isSpecialEntry(entry: string): boolean {
  return (
    /^---.*---$/.test(entry) || entry === "..." || entry === "z...a" || entry.startsWith("!") || entry.startsWith("[")
  );
}

describe("the committed documentation", () => {
  it("has a front page and pages to read", async () => {
    const pages = await readPages();
    assert.ok(pages.some((page) => page.file === "(docs)/index.mdx"));
    assert.ok(pages.length > 10);
  });

  it("has no link to a page or heading that does not exist", async () => {
    const pages = await readPages();
    // Guard against checking nothing: the pages do link to each other.
    assert.ok(pages.flatMap((page) => extractLinks(page.source)).length > 20);
    assert.deepEqual(brokenLinks(pages, await generatedPages(), await staticFiles()), []);
  });

  it("lists in every sidebar file only pages and folders that exist", async () => {
    const files = await readdir(docsDirectory, { recursive: true });
    const sidebars = files.filter((file) => path.basename(file) === "meta.json");
    const apiFolders = new Set((await generatedPages()).map((url) => url.split("/").at(-2)));
    assert.ok(sidebars.length > 0);
    for (const sidebar of sidebars) {
      const meta: unknown = JSON.parse(await readFile(path.join(docsDirectory, sidebar), "utf8"));
      assert.ok(typeof meta === "object" && meta !== null && "pages" in meta && Array.isArray(meta.pages), sidebar);
      const folder = path.join(docsDirectory, path.dirname(sidebar));
      const generated = path.dirname(sidebar) === "api-reference" ? apiFolders : new Set();
      for (const entry of meta.pages.map(String).filter((page) => !isSpecialEntry(page))) {
        const name = entry.replace(/^\.\.\./, "");
        const exists =
          existsSync(path.join(folder, `${name}.mdx`)) || existsSync(path.join(folder, name)) || generated.has(name);
        assert.ok(exists, `${sidebar} lists ${entry}, which does not exist`);
      }
    }
  });
});
