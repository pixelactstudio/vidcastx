import { createFileRoute, Outlet } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { staticFunctionMiddleware } from "@tanstack/start-static-server-functions";
import { useFumadocsLoader } from "fumadocs-core/source/client";
import { DocsLayout } from "fumadocs-ui/layouts/docs";

import { docsOptions } from "#docs/lib/layout";
import { source } from "#docs/lib/source";

// The static middleware writes the result to a JSON file while the site is prerendered, and the browser reads that
// file instead of calling a server: the published site is plain files.
const loadPageTree = createServerFn({ method: "GET" })
  .middleware([staticFunctionMiddleware])
  .handler(async () => ({ pageTree: await source.serializePageTree(source.getPageTree()) }));

export const Route = createFileRoute("/docs")({
  loader: () => loadPageTree(),
  // The page tree is the same for every page: load it once.
  staleTime: Number.POSITIVE_INFINITY,
  component: Layout,
});

function Layout() {
  const { pageTree } = useFumadocsLoader(Route.useLoaderData());

  return (
    <DocsLayout {...docsOptions()} tree={pageTree}>
      <Outlet />
    </DocsLayout>
  );
}
