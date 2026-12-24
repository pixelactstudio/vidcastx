import { Suspense, use } from "react";
import { createFileRoute, notFound, rootRouteId } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { staticFunctionMiddleware } from "@tanstack/start-static-server-functions";
import { getBreadcrumbItems } from "fumadocs-core/breadcrumb";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from "fumadocs-ui/layouts/docs/page";

import { OpenAPIPage } from "#docs/components/api-page";
import { getMDXComponents } from "#docs/components/mdx";
import { docs } from "#docs/lib/collections";
import { docsHead } from "#docs/lib/seo";
import { GITHUB_URL, getPageImageUrl, getPageMarkdownUrl } from "#docs/lib/shared";
import { source } from "#docs/lib/source";

function parseSplat(input: unknown): string {
  if (typeof input !== "string") throw new TypeError("Expected the docs path as a string");
  return input;
}

/** The page's place in the navigation, for the breadcrumb in search results. */
function breadcrumbOf(url: string): { name: string; url: string }[] {
  return getBreadcrumbItems(url, source.getPageTree(), { includePage: true }).flatMap((item) =>
    typeof item.name === "string" && item.url ? [{ name: item.name, url: item.url }] : [],
  );
}

// The static middleware writes each result to a JSON file while the site is prerendered, and the browser reads that
// file on client-side navigation: the published site needs no server.
const loadPage = createServerFn({ method: "GET" })
  .middleware([staticFunctionMiddleware])
  .validator(parseSplat)
  .handler(({ data: splat }) => {
    const slugs = splat.split("/").filter((segment) => segment.length > 0);
    const page = source.getPage(slugs);
    if (!page) return null;

    const shared = {
      url: page.url,
      title: page.data.title,
      description: page.data.description ?? "",
      breadcrumb: breadcrumbOf(page.url),
    };
    if (page.type === "openapi") {
      const props = page.data.getOpenAPIPageProps();
      return {
        ...shared,
        type: "openapi" as const,
        // API pages share the image of the API reference.
        imageUrl: getPageImageUrl(["api-reference"]),
        // The page names its operations; the document itself loads in the browser (`components/api-page.tsx`).
        document: props.document,
        operations: props.operations ?? [],
      };
    }
    return {
      ...shared,
      type: "docs" as const,
      path: page.path,
      imageUrl: getPageImageUrl(page.slugs),
      markdownUrl: getPageMarkdownUrl(page.slugs),
      githubUrl: `${GITHUB_URL}/blob/dev/apps/docs/content/docs/${page.path}`,
    };
  });

export const Route = createFileRoute("/docs/$")({
  loader: async ({ params }) => {
    const data = await loadPage({ data: params._splat ?? "" });
    // The root's page: inside the docs layout it would sit under a second header, beside an empty sidebar.
    if (!data) throw notFound({ routeId: rootRouteId });

    if (data.type === "docs") await docs.getPage(data.path)?.preload();
    return data;
  },
  head: ({ loaderData }) => (loaderData ? docsHead(loaderData) : {}),
  component: Page,
});

function Page() {
  const data = Route.useLoaderData();

  if (data.type === "openapi") {
    return (
      <DocsPage full className="xl:pt-12">
        <DocsTitle>{data.title}</DocsTitle>
        {/* The operation renders its own description, as Markdown. */}
        <DocsBody>
          <OpenAPIPage document={data.document} operations={data.operations} showDescription payload={{}} />
        </DocsBody>
      </DocsPage>
    );
  }

  return (
    <Suspense>
      <Content
        path={data.path}
        title={data.title}
        description={data.description}
        markdownUrl={data.markdownUrl}
        githubUrl={data.githubUrl}
      />
    </Suspense>
  );
}

interface ContentProps {
  path: string;
  title: string;
  description: string;
  markdownUrl: string;
  githubUrl: string;
}

function Content({ path, title, description, markdownUrl, githubUrl }: ContentProps) {
  const page = docs.getPage(path);
  if (!page) throw new Error(`Unknown docs page: ${path}`);

  const { toc } = use(page.load());
  const MDX = page.body;

  return (
    <DocsPage toc={toc} tableOfContent={{ style: "clerk" }} className="max-w-206 justify-self-start xl:pt-12">
      <DocsTitle>{title}</DocsTitle>
      <DocsDescription>{description}</DocsDescription>
      <div className="-mt-4 flex flex-row flex-wrap items-center gap-2 border-b pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl} />
      </div>
      <DocsBody>
        <MDX components={getMDXComponents()} />
      </DocsBody>
    </DocsPage>
  );
}
