/**
 * Checks the links between documentation pages. Pure: it takes page sources
 * and reports the links that lead nowhere, so it is easy to test.
 * `docs-links.integration.test.ts` runs it over the committed content.
 */

/** Where the docs live on the site. */
export const DOCS_ROUTE = "/docs";

export interface DocsPage {
  /** Path inside `content/docs`, e.g. `concepts/playback.mdx`. */
  file: string;
  /** The page's MDX source. */
  source: string;
}

/**
 * `concepts/playback.mdx` is served at `/docs/concepts/playback`; an `index` file serves its folder, and a folder
 * in parentheses, like `(docs)`, groups files without taking part in their URL.
 */
export function pageUrl(file: string): string {
  const segments = file
    .replace(/\.mdx?$/, "")
    .split("/")
    .filter((segment) => !/^\(.+\)$/.test(segment));
  if (segments.at(-1) === "index") segments.pop();
  return [DOCS_ROUTE, ...segments].join("/");
}

/** Removes fenced code blocks, which hold example text and not links or headings. */
function withoutCodeFences(markdown: string): string {
  return markdown.replaceAll(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, "");
}

/** Removes inline code, which may show a link without being one. */
function withoutInlineCode(markdown: string): string {
  return markdown.replaceAll(/`[^`\n]*`/g, "");
}

const MARKDOWN_LINK = /\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const HTML_HREF = /\bhref=(?:"([^"]*)"|'([^']*)'|\{"([^"]*)"\})/g;

/** Every link target in a page: `[text](target)` and `href="target"`, never ones inside code. */
export function extractLinks(markdown: string): string[] {
  const text = withoutInlineCode(withoutCodeFences(markdown));
  const targets: string[] = [];
  for (const match of text.matchAll(MARKDOWN_LINK)) {
    if (match[1] !== undefined) targets.push(match[1]);
  }
  for (const match of text.matchAll(HTML_HREF)) {
    const target = match[1] ?? match[2] ?? match[3];
    if (target !== undefined) targets.push(target);
  }
  return targets;
}

/** The id GitHub (and Fumadocs) gives a heading: lowercase, punctuation dropped, spaces as hyphens. */
export function slugify(heading: string): string {
  return heading
    .replaceAll(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .trim()
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\p{M}_\- ]/gu, "")
    .replaceAll(" ", "-");
}

const HEADING = /^#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const EXPLICIT_ID = /\s*\[#([^\]\s]+)\]\s*$/;

/** The anchors a page offers: one per heading, `-1`, `-2`… for repeats, or a heading's explicit `[#id]`. */
export function headingAnchors(markdown: string): Set<string> {
  const anchors = new Set<string>();
  const seen = new Map<string, number>();
  for (const line of withoutCodeFences(markdown).split("\n")) {
    const heading = HEADING.exec(line)?.[1];
    if (heading === undefined) continue;
    const explicit = EXPLICIT_ID.exec(heading)?.[1];
    if (explicit !== undefined) {
      anchors.add(explicit);
      continue;
    }
    const slug = slugify(heading);
    const count = seen.get(slug) ?? 0;
    seen.set(slug, count + 1);
    anchors.add(count === 0 ? slug : `${slug}-${String(count)}`);
  }
  return anchors;
}

const SITE = "https://docs.invalid";

/**
 * The links that lead nowhere, each as `file: target (why)`: a page that does
 * not exist, or an `#anchor` that no heading of the target page has. Targets
 * resolve against the page's URL the way a browser does. Links to other sites
 * are not checked. `generatedPages` are URLs of pages with no MDX source, the
 * API reference's operations: a link to one is checked, its anchors are not.
 * `files` are the URLs of the site's static files, such as the screenshots in
 * `public/`: a link or an image may point at one.
 */
export function brokenLinks(
  pages: readonly DocsPage[],
  generatedPages: readonly string[] = [],
  files: readonly string[] = [],
): string[] {
  const anchorsByUrl = new Map(pages.map((page) => [pageUrl(page.file), headingAnchors(page.source)]));
  const generated = new Set(generatedPages);
  const staticFiles = new Set(files);
  const broken: string[] = [];
  for (const page of pages) {
    const base = new URL(pageUrl(page.file), SITE);
    for (const target of extractLinks(page.source)) {
      const url = URL.canParse(target, base) ? new URL(target, base) : null;
      if (url === null) {
        broken.push(`${page.file}: ${target} (not a valid link)`);
        continue;
      }
      if (url.origin !== SITE || staticFiles.has(url.pathname)) continue;
      const path = url.pathname.replace(/\.mdx?$/, "").replace(/(?<=.)\/$/, "");
      if (generated.has(path)) continue;
      const anchors = anchorsByUrl.get(path);
      const fragment = decodeURIComponent(url.hash.slice(1));
      if (anchors === undefined) broken.push(`${page.file}: ${target} (no such page)`);
      else if (fragment !== "" && !anchors.has(fragment)) broken.push(`${page.file}: ${target} (no such heading)`);
    }
  }
  return broken;
}
