import { defineDocs } from "fumadocs-mdx/macro";

// `defineDocs` is a build-time macro: the fumadocs-mdx Vite plugin compiles
// every MDX file under `content/docs` and replaces this call with the result.
// It lives apart from `source.ts`, which is server-only (it reads the OpenAPI
// document from disk), so the browser can import the compiled pages.
export const docs = defineDocs({
  dir: "content/docs",
  docs: {
    async: true,
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
});
