import { createGetUrl } from "fumadocs-core/source";

export const APP_NAME = "VidcastX";
export const SITE_NAME = "VidcastX Docs";
/** Where the documentation is published. Canonical URLs, the sitemap and social images use it. */
export const SITE_URL = "https://vidcastx.damnlabs.com";
export const SITE_DESCRIPTION =
  "Documentation for VidcastX, open-source video infrastructure you host yourself: uploads, HLS transcoding, secure playback, live streaming, AI captions and search, webhooks and a REST API.";
export const GITHUB_URL = "https://github.com/pixelactstudio/vidcastx";
export const DOCS_ROUTE = "/docs";
export const OG_IMAGE_ROUTE = "/og/docs";

const getDocsUrl = createGetUrl(DOCS_ROUTE);
const getImageUrl = createGetUrl(OG_IMAGE_ROUTE);

/** URL of a page's raw-markdown twin: `["a", "b"]` → `/docs/a/b.md`, `[]` → `/docs/index.md`. */
export function getPageMarkdownUrl(slugs: readonly string[]): string {
  const last = slugs.at(-1);
  const segments = last === undefined ? ["index.md"] : [...slugs.slice(0, -1), `${last}.md`];
  return getDocsUrl(segments);
}

/** Inverse of `getPageMarkdownUrl`: `["a", "b.md"]` → `["a", "b"]`, `["index.md"]` → `[]`. */
export function decodeMarkdownUrl(segments: readonly string[]): string[] {
  const last = segments.at(-1);
  if (last === undefined) return [];

  const slugs = [...segments.slice(0, -1), last.replace(/\.md$/, "")];
  return slugs.length === 1 && slugs[0] === "index" ? [] : slugs;
}

/** URL of a page's social image: `["video", "uploads"]` → `/og/docs/video/uploads/image.png`. */
export function getPageImageUrl(slugs: readonly string[]): string {
  return getImageUrl([...slugs, "image.png"]);
}

/** Inverse of `getPageImageUrl`: `["video", "uploads", "image.png"]` → `["video", "uploads"]`. */
export function decodeImageUrl(segments: readonly string[]): string[] {
  return segments.filter((segment) => segment.length > 0).slice(0, -1);
}

/** The absolute URL of a path on the published site. */
export function absoluteUrl(pathname: string): string {
  return new URL(pathname, SITE_URL).href;
}
