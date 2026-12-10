import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { fumadocsMdx } from "fumadocs-mdx/vite";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

import { prerenderPages } from "./scripts/site-pages.ts";

const contentFiles = readdirSync(path.join(import.meta.dirname, "content/docs"), { recursive: true, encoding: "utf8" });
const openapiDocument: unknown = JSON.parse(
  readFileSync(path.join(import.meta.dirname, "content/openapi.json"), "utf8"),
);

const config = defineConfig({
  plugins: [
    fumadocsMdx(),
    tsconfigPaths({ projects: ["./tsconfig.json"] }),
    tailwindcss(),
    // The whole site is prerendered to files: pages, their markdown twins, the search index, the sitemap and the
    // data client-side navigation reads. `dist/client` is the static site; no server runs in production.
    tanstackStart({
      prerender: { enabled: true, crawlLinks: true, failOnError: true },
      pages: prerenderPages(contentFiles, openapiDocument).map((page) => ({ path: page })),
      // Match the repo's formatter quote/semicolon style in the generated routeTree.gen.ts.
      router: { quoteStyle: "double", semicolons: true },
    }),
    viteReact(),
  ],
});

export default config;
