/**
 * Writes every page's social image after `vite build`. The prerenderer saves responses as text, which would break
 * a PNG, so the images are drawn here from the built pages: each page whose `og:image` is its own gets one, from its
 * `og:title` and `og:description`.
 *
 * Usage: node scripts/og-images.ts [site directory, default dist/client]
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { SocialCard } from "../src/lib/og-image.ts";
import { renderSocialCard } from "../src/lib/og-image.ts";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'" };

function decodeEntities(text: string): string {
  return text.replaceAll(/&(#x27|#39|amp|lt|gt|quot|apos);/g, (entity, name: string) => ENTITIES[name] ?? entity);
}

/** The `<meta>` values of a page by `property` or `name`. */
export function metaOf(html: string): Map<string, string> {
  const meta = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/g)) {
    const attributes = new Map(
      [...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((match) => [match[1] ?? "", decodeEntities(match[2] ?? "")]),
    );
    const key = attributes.get("property") ?? attributes.get("name");
    const content = attributes.get("content");
    if (key !== undefined && content !== undefined) meta.set(key, content);
  }
  return meta;
}

/** The URL path a built `index.html` serves: `docs/video/index.html` → `/docs/video`. */
export function routeOf(file: string): string {
  const directory = path.posix.dirname(file.split(path.sep).join("/"));
  return directory === "." ? "/" : `/${directory}`;
}

/** The card of a page whose social image is its own, `/og/docs/a/image.png` for `/docs/a`; otherwise `null`. */
export function cardOf(route: string, html: string): (SocialCard & { image: string }) | null {
  const meta = metaOf(html);
  const image = meta.get("og:image");
  if (image === undefined) return null;
  const imagePath = new URL(image).pathname;
  if (imagePath !== `/og${route}/image.png`) return null;
  return {
    image: imagePath,
    title: meta.get("og:title") ?? "",
    description: meta.get("og:description") ?? "",
    path: route,
  };
}

async function writeCard(siteDirectory: string, card: SocialCard & { image: string }): Promise<void> {
  const response = renderSocialCard(card);
  const output = path.join(siteDirectory, card.image);
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, Buffer.from(await response.arrayBuffer()));
}

export async function writeSocialImages(siteDirectory: string): Promise<number> {
  const files = await readdir(siteDirectory, { recursive: true });
  let written = 0;
  for (const file of files.filter((candidate) => path.basename(candidate) === "index.html")) {
    const card = cardOf(routeOf(file), await readFile(path.join(siteDirectory, file), "utf8"));
    if (card === null) continue;
    await writeCard(siteDirectory, card);
    written += 1;
  }
  return written;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const siteDirectory = path.resolve(process.argv[2] ?? "dist/client");
  const written = await writeSocialImages(siteDirectory);
  console.warn(`og-images: wrote ${String(written)} social images to ${siteDirectory}`);
}
