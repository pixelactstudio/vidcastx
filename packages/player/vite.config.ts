import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const src = (path: string) => fileURLToPath(new URL(`src/${path}`, import.meta.url));
const dist = (path: string) => fileURLToPath(new URL(`dist/${path}`, import.meta.url));

/**
 * One config, three jobs:
 *
 * - `vite` (dev): serves the test page in `src/test-page`, which plays a public and a signed video.
 * - `vite build`: the npm package, ES modules with Video.js and React left to the consumer's bundler.
 * - `vite build --mode cdn`: one self-contained, minified script for a `<script>` tag, Video.js and
 *   hls.js included. The build prints the size of every file (raw and gzip).
 */
export default defineConfig(({ command, mode }) => {
  if (command === "serve") {
    return { root: src("test-page"), server: { port: 4003 } };
  }

  if (mode === "cdn") {
    return {
      define: { "process.env.NODE_ENV": JSON.stringify("production") },
      build: {
        outDir: dist("cdn"),
        emptyOutDir: true,
        sourcemap: true,
        target: "es2022",
        lib: {
          entry: src("index.ts"),
          formats: ["iife"],
          name: "VidcastxPlayer",
          fileName: () => "vidcastx-player.js",
        },
        rollupOptions: { output: { inlineDynamicImports: true } },
      },
    };
  }

  return {
    build: {
      outDir: dist(""),
      emptyOutDir: true,
      sourcemap: true,
      target: "es2022",
      minify: false,
      lib: {
        entry: {
          index: src("index.ts"),
          react: src("react.ts"),
          embed: src("embed.ts"),
          "text-on": src("core/text-on.ts"),
        },
        formats: ["es"],
      },
      rollupOptions: {
        external: [/^@videojs\//, /^react(\/.*)?$/],
      },
    },
  };
});
