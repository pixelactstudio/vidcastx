import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { beforeAll, describe, it } from "vitest";

import { pageUrl } from "./docs-links.ts";
import { writeSocialImages } from "./og-images.ts";
import { apiPageUrls, markdownUrl } from "./site-pages.ts";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsDirectory = path.join(root, "content/docs");
const PUBLISHED_AT = "https://vidcastx.damnlabs.com";
const siteDirectory = path.join(root, "dist/client");
const SITE = "https://docs.invalid";
const BUILD_TIMEOUT_MS = 10 * 60 * 1000;

/** The prerendered HTML of every page, keyed by URL path, after a real production build. */
const built = new Map<string, string>();

async function sourcePages(): Promise<{ file: string; title: string }[]> {
  const files = await readdir(docsDirectory, { recursive: true });
  return Promise.all(
    files
      .filter((file) => file.endsWith(".mdx"))
      .toSorted()
      .map(async (file) => {
        const source = await readFile(path.join(docsDirectory, file), "utf8");
        const title = /^title:\s*(.+)$/m.exec(source)?.[1]?.replaceAll(/^["']|["']$/g, "");
        assert.ok(title, `${file} has no title in its front matter`);
        return { file, title };
      }),
  );
}

async function readBuiltPages(): Promise<void> {
  const files = await readdir(siteDirectory, { recursive: true });
  for (const file of files.filter((candidate) => candidate.endsWith("index.html"))) {
    const route = `/${path.dirname(file)}`.replace(/\/\.$/, "/");
    built.set(route, await readFile(path.join(siteDirectory, file), "utf8"));
  }
}

function idsOf(html: string): Set<string> {
  return new Set([...html.matchAll(/\sid="([^"]*)"/g)].map((match) => match[1] ?? ""));
}

function linksOf(html: string): string[] {
  return [...html.matchAll(/<a\s[^>]*?href="([^"]*)"/g)].map((match) => (match[1] ?? "").replaceAll("&amp;", "&"));
}

function normalise(route: string): string {
  return route.length > 1 ? route.replace(/\/$/, "") : route;
}

describe("the built documentation site", () => {
  beforeAll(async () => {
    await run(path.join(root, "node_modules/.bin/vite"), ["build"], {
      cwd: root,
      // Vitest runs with NODE_ENV=test, and the build writes the page data files only for production.
      // oxlint-disable-next-line no-restricted-properties -- execFile's `env` replaces the environment, so it is rebuilt here
      env: { ...process.env, NODE_ENV: "production" },
      timeout: BUILD_TIMEOUT_MS,
      maxBuffer: 64 * 1024 * 1024,
    });
    await readBuiltPages();
    await writeSocialImages(siteDirectory);
  }, BUILD_TIMEOUT_MS);

  it("renders every page of the content, under its own title", async () => {
    for (const { file, title } of await sourcePages()) {
      const html = built.get(pageUrl(file));
      assert.ok(html, `${file} was not rendered at ${pageUrl(file)}`);
      assert.ok(html.includes(title), `${file} does not show its title "${title}"`);
    }
  });

  it("renders the home page and the documentation's front page", () => {
    assert.ok(built.has("/"));
    assert.ok(built.has("/docs"));
  });

  it("renders a page for every API operation", async () => {
    const document: unknown = JSON.parse(await readFile(path.join(root, "content/openapi.json"), "utf8"));
    const urls = apiPageUrls(document);
    assert.ok(urls.length > 50, `only ${String(urls.length)} operations were found`);
    for (const url of urls) assert.ok(built.has(url), `${url} was not rendered`);
  });

  it("gives every page a canonical URL, a description and its markdown twin", async () => {
    for (const { file } of await sourcePages()) {
      const url = pageUrl(file);
      const html = built.get(url) ?? "";
      assert.ok(html.includes(`<link rel="canonical" href="${PUBLISHED_AT}${url}"/>`), `${url} has no canonical URL`);
      assert.match(html, /<meta name="description" content="[^"]+"/, `${url} has no description`);
      assert.ok(existsSync(path.join(siteDirectory, markdownUrl(url))), `${url} has no markdown twin`);
    }
  });

  it("draws a social image for every page", async () => {
    for (const { file } of await sourcePages()) {
      const image = path.join(siteDirectory, "og", pageUrl(file), "image.png");
      assert.ok(existsSync(image), `${pageUrl(file)} has no social image`);
      assert.equal((await readFile(image)).subarray(1, 4).toString(), "PNG");
    }
  });

  it("lists every page in the sitemap, which robots.txt points to", async () => {
    const sitemap = await readFile(path.join(siteDirectory, "sitemap.xml"), "utf8");
    for (const route of built.keys()) {
      if (route === "/" || route.startsWith("/docs")) {
        assert.ok(sitemap.includes(`<loc>${PUBLISHED_AT}${route}</loc>`), `${route} is not in the sitemap`);
      }
    }
    const robots = await readFile(path.join(siteDirectory, "robots.txt"), "utf8");
    assert.ok(robots.includes(`Sitemap: ${PUBLISHED_AT}/sitemap.xml`));
  });

  it("works without a server: the search index and page data are files", async () => {
    const index: unknown = JSON.parse(await readFile(path.join(siteDirectory, "api/search.json"), "utf8"));
    assert.ok(typeof index === "object" && index !== null && "type" in index && index.type === "advanced");
    const cache = await readdir(path.join(siteDirectory, "__tsr/staticServerFnCache"));
    // One file per page, and one for the navigation.
    assert.ok(cache.length > built.size / 2, `only ${String(cache.length)} server function results were saved`);
    assert.ok(existsSync(path.join(siteDirectory, "openapi.json")));
    assert.ok(existsSync(path.join(siteDirectory, "llms.txt")));
  });

  it("links every page only to pages, headings and files that exist", () => {
    const missing: string[] = [];
    let checked = 0;
    for (const [route, html] of built) {
      const from = new URL(route, SITE);
      for (const link of linksOf(html)) {
        const url = new URL(link, from);
        if (url.origin !== SITE) continue;
        checked += 1;
        const target = built.get(normalise(url.pathname));
        const asset = path.join(siteDirectory, url.pathname);
        if (target === undefined && !existsSync(asset)) {
          missing.push(`${route}: ${link} (no such page)`);
        } else if (
          target !== undefined &&
          url.hash.length > 1 &&
          !idsOf(target).has(decodeURIComponent(url.hash.slice(1)))
        ) {
          missing.push(`${route}: ${link} (no such heading)`);
        }
      }
    }
    // Guard against checking nothing: every page links at least to the site's navigation.
    assert.ok(checked > 100, `only ${String(checked)} links were found`);
    assert.deepEqual(missing, []);
  });
});
