import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

/**
 * The addresses the browser needs, written into every page by the server (`publicEnvScript`) as
 * `window.__VIDCASTX_ENV__`. They are read when the container starts, not when the image is built, so one
 * image serves every install.
 */
interface PublicEnv {
  VITE_APP_URL?: string | undefined;
  VITE_API_URL?: string | undefined;
  VITE_DOCS_URL?: string | undefined;
  VITE_PRODUCT_NAME?: string | undefined;
}

declare global {
  interface Window {
    __VIDCASTX_ENV__?: PublicEnv;
  }
}

/**
 * Where the settings come from. In the browser: the object the server wrote into the page. On the server: the
 * process environment, which a container sets when it starts (`VITE_*` is the name in dev too). Either falls back
 * to `import.meta.env`, which Vite fills from `.env` files in dev.
 */
function runtimeEnv(): Record<string, string | boolean | undefined> {
  if (typeof window !== "undefined") return { ...import.meta.env, ...window.__VIDCASTX_ENV__ };
  return { ...import.meta.env, ...process.env };
}

export const env = createEnv({
  server: {
    API_URL: z.url().default("http://localhost:4001"),
  },

  clientPrefix: "VITE_",

  client: {
    VITE_APP_URL: z.url().default("http://localhost:4000"),
    VITE_API_URL: z.url().default("http://localhost:4001"),
    // Address of the docs site (apps/docs); the developer pages link to its API reference. Unset: no link.
    VITE_DOCS_URL: z.url().optional(),
    // The product's name on the public watch page, page titles and oEmbed, for an install under its own
    // name. An organization's brand name replaces it on its own videos.
    VITE_PRODUCT_NAME: z.string().trim().min(1).max(60).default("Vidcastx"),
  },

  // Every value is read at runtime, never inlined at build time: a container sets the public addresses and points
  // the server at the internal API address (API_URL).
  runtimeEnv: runtimeEnv(),
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});

/** The script that hands the validated public addresses to the browser, before any module runs. */
export function publicEnvScript(): string {
  const publicEnv: PublicEnv = {
    VITE_APP_URL: env.VITE_APP_URL,
    VITE_API_URL: env.VITE_API_URL,
    VITE_DOCS_URL: env.VITE_DOCS_URL,
    VITE_PRODUCT_NAME: env.VITE_PRODUCT_NAME,
  };
  // `<` is escaped so a value can never close the script element.
  return `window.__VIDCASTX_ENV__=${JSON.stringify(publicEnv).replaceAll("<", String.raw`\u003c`)};`;
}
