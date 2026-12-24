import path from "node:path";
import { createOpenAPI } from "fumadocs-openapi/server";

/** The document the API exports (`pnpm --filter api openapi:export`). CI regenerates it when a route changes. */
export const OPENAPI_DOCUMENT = path.join(process.cwd(), "content/openapi.json");

export const openapi = createOpenAPI({
  input: { vidcastx: OPENAPI_DOCUMENT },
  // The document weighs 470 kB. Each API page names it instead of carrying it, and the browser loads it once
  // (`components/api-page.tsx`).
  includeDocument: false,
});
