import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { buildOpenApiDocument } from "./document";

/**
 * Writes the API's OpenAPI document to `apps/docs/content/openapi.json`
 * (or the path given as the first argument). Builds the app in-process, so no
 * server, database or Redis is needed: `pnpm --filter api openapi:export`.
 */
const DEFAULT_OUTPUT = path.resolve(import.meta.dir, "../../../docs/content/openapi.json");

async function main(): Promise<void> {
  const output = path.resolve(process.argv[2] ?? DEFAULT_OUTPUT);
  const document = await buildOpenApiDocument();
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(document, null, 2)}\n`);
  console.warn(`OpenAPI document written to ${output}`);
}

try {
  await main();
} catch (error) {
  console.error("OpenAPI export failed", error);
  process.exitCode = 1;
} finally {
  // Importing the app opens Redis and Postgres clients that would keep the process alive.
  process.exit(process.exitCode ?? 0);
}
