import type { InferPageType } from "fumadocs-core/source";
import { llms, loader } from "fumadocs-core/source";

import { slugify } from "#docs/lib/api-slugs";
import { docs } from "#docs/lib/collections";
import { openapi } from "#docs/lib/openapi";
import { DOCS_ROUTE } from "#docs/lib/shared";

/** Parts whose first page is named after the part: in the sidebar it reads "Overview". */
const OVERVIEWS = new Set(["api-reference", "guides", "contributing"].map((part) => `${DOCS_ROUTE}/${part}`));

// Server-only: the OpenAPI pages are built from the document on disk.
export const source = loader(
  {
    docs: docs.toFumadocsSource(),
    // One page per operation, in a folder per tag: `/docs/api-reference/videos/list-videos`.
    openapi: await openapi.staticSource({
      baseDir: "api-reference",
      per: "operation",
      groupBy: "tag",
      slugify,
      name: (output) => slugify(output.info.title),
    }),
  },
  {
    baseUrl: DOCS_ROUTE,
    plugins: [openapi.loaderPlugin()],
    pageTree: {
      transformers: [
        {
          file: (node) => (OVERVIEWS.has(node.url) ? { ...node, name: "Overview" } : node),
          // A tag's folder takes its name from the URL slug, which lower-cases the initials.
          folder: (node) => (node.name === "Api keys" ? { ...node, name: "API keys" } : node),
        },
      ],
    },
  },
);

export type DocsPage = InferPageType<typeof source>;

/** The operations an API page documents: `GET /api/v1/videos`. */
export function endpointsOf(page: DocsPage): string[] {
  if (page.type !== "openapi") return [];
  return (page.data.getOpenAPIPageProps().operations ?? []).map(
    (operation) => `${operation.method.toUpperCase()} ${operation.path}`,
  );
}

async function pageText(page: DocsPage): Promise<string> {
  if (page.type === "openapi") {
    const routes = endpointsOf(page).map((endpoint) => `\`${endpoint}\``);
    return [...routes, page.data.description ?? ""].join("\n\n").trim();
  }
  return page.data.getText("processed");
}

export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${page.url})\n\n${await pageText(page)}`,
});
