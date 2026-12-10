import type { AdvancedIndex } from "fumadocs-core/search/server";
import { createFileRoute } from "@tanstack/react-router";
import { createFromSource } from "fumadocs-core/search/server";

import type { DocsPage } from "#docs/lib/source";
import { endpointsOf, source } from "#docs/lib/source";

/**
 * An API page is indexed by its title, description and endpoint, not by every field of its schemas: those would
 * make up most of the index the browser downloads, and nobody searches for them.
 */
async function indexOf(page: DocsPage): Promise<AdvancedIndex> {
  const base = { id: page.url, url: page.url, title: page.data.title ?? "", description: page.data.description };
  if (page.type === "openapi") {
    const contents = endpointsOf(page).map((content) => ({ heading: undefined, content }));
    return { ...base, structuredData: { headings: [], contents } };
  }
  const { structuredData } = await page.data.load();
  return { ...base, structuredData };
}

// The search index, written to a file when the site is prerendered. The search dialog downloads it once and
// searches in the browser (`components/search.tsx`), so the published site needs no search server.
// Results come back by relevance, so the index needs no sort data, which would be 40% of the file.
const search = createFromSource(source, { language: "english", buildIndex: indexOf, sort: { enabled: false } });

export const Route = createFileRoute("/api/search.json")({
  server: {
    handlers: {
      GET: () => search.staticGET(),
    },
  },
});
