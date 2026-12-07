import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GENERATED_MARKER, isOpenApiDocument, renderApiReference } from "./api-reference.ts";

/**
 * Regenerates `content/docs/api-reference/` from `content/openapi.json`
 * (written by `pnpm --filter api openapi:export`). Pages that are not
 * generated (`index.mdx`, `verifying-webhooks.mdx`) are never touched.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const specPath = path.join(root, "content/openapi.json");
const outputDir = path.join(root, "content/docs/api-reference");

async function removeStaleGeneratedPages(keep: Set<string>): Promise<void> {
  const existing = await readdir(outputDir);
  for (const file of existing) {
    if (keep.has(file) || !file.endsWith(".mdx")) continue;
    const content = await readFile(path.join(outputDir, file), "utf8");
    if (content.includes(GENERATED_MARKER)) await rm(path.join(outputDir, file));
  }
}

async function main(): Promise<void> {
  const spec: unknown = JSON.parse(await readFile(specPath, "utf8"));
  if (!isOpenApiDocument(spec)) throw new TypeError(`${specPath} is not an OpenAPI document`);

  const files = renderApiReference(spec);
  await mkdir(outputDir, { recursive: true });
  await removeStaleGeneratedPages(new Set(files.map((file) => file.path)));
  await Promise.all(files.map(async (file) => writeFile(path.join(outputDir, file.path), file.content)));
  console.warn(`Wrote ${String(files.length)} files to ${outputDir}`);
}

try {
  await main();
} catch (error) {
  console.error("API reference generation failed", error);
  process.exitCode = 1;
}
