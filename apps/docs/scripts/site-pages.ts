/**
 * The pages the build prerenders beyond the ones it finds by following links: the prerenderer only follows
 * `<a href>`, so pages reached through a collapsed sidebar folder or a button would be left out, and so would
 * the files nothing links to, such as the sitemap.
 */
import { slugify } from "../src/lib/api-slugs.ts";
import { DOCS_ROUTE, pageUrl } from "./docs-links.ts";

const HTTP_METHODS = new Set(["get", "put", "post", "delete", "patch", "head", "options", "trace"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function operationTags(operation: Record<string, unknown>): string[] {
  const tags = Array.isArray(operation.tags) ? operation.tags.filter((tag) => typeof tag === "string") : [];
  return tags.length > 0 ? tags : ["unknown"];
}

function operationTitle(method: string, path: string, operation: Record<string, unknown>): string {
  if (typeof operation.summary === "string") return operation.summary;
  if (typeof operation.operationId === "string") return operation.operationId;
  return `${method} ${path}`;
}

/**
 * The URL of every API reference page, the way `src/lib/source.ts` names them: one page per operation, in a
 * folder per tag, both named by `slugify`. `/docs/api-reference/videos/list-videos`.
 */
export function apiPageUrls(document: unknown): string[] {
  if (!isRecord(document) || !isRecord(document.paths)) return [];
  const urls: string[] = [];
  for (const [path, pathItem] of Object.entries(document.paths)) {
    if (!isRecord(pathItem)) continue;
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!HTTP_METHODS.has(method) || !isRecord(operation)) continue;
      const name = slugify(operationTitle(method, path, operation));
      for (const tag of operationTags(operation)) urls.push(`${DOCS_ROUTE}/api-reference/${slugify(tag)}/${name}`);
    }
  }
  return urls;
}

/** The markdown twin of a page: `/docs/a/b` → `/docs/a/b.md`, `/docs` → `/docs/index.md`. */
export function markdownUrl(url: string): string {
  return url === DOCS_ROUTE ? `${DOCS_ROUTE}/index.md` : `${url}.md`;
}

/**
 * The routes that answer with a file instead of a page. The build only finds routes with a component on its own,
 * so these have to be named.
 */
const SITE_FILES = [
  "/sitemap.xml",
  "/robots.txt",
  "/api/search.json",
  "/openapi.json",
  "/llms.txt",
  "/llms-full.txt",
] as const;

/**
 * Every content page, its markdown twin, every API reference page and the site's files. `files` are paths inside
 * `content/docs`.
 */
export function prerenderPages(files: readonly string[], document: unknown): string[] {
  const pages = files.filter((file) => file.endsWith(".mdx")).map((file) => pageUrl(file));
  return [...pages, ...pages.map((url) => markdownUrl(url)), ...apiPageUrls(document), ...SITE_FILES];
}
