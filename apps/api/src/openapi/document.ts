import type { ElysiaOpenAPIConfig } from "@elysiajs/openapi";
import { openapi } from "@elysiajs/openapi";
import { Elysia } from "elysia";

import { app } from "../app";
import { API_TAGS } from "./operation";

/** The parts of the generated document this repo reads. */
export interface OpenApiDocument {
  openapi: string;
  info: { title: string; version: string };
  paths: Record<string, Record<string, unknown>>;
  tags?: { name: string; description?: string }[];
  components?: { securitySchemes?: Record<string, Record<string, string>> };
}

const SPEC_PATH = "/openapi/json";

/**
 * The OpenAPI settings shared by the live server (`/openapi`) and the docs
 * export. Internal routes (`/api/internal`, worker-to-API only) never belong
 * in the public reference, so they are excluded here.
 */
export function openApiOptions(): ElysiaOpenAPIConfig {
  return {
    documentation: {
      info: {
        title: "Vidcastx API",
        version: "1.0.0",
        description:
          "Video infrastructure: upload, transcode, play back and share video. " +
          "Authenticate with an API key (`Authorization: Bearer vcx_live_…`) or a signed-in session.",
        license: { name: "MIT", url: "https://opensource.org/license/mit" },
      },
      tags: API_TAGS.map((tag) => ({ ...tag })),
      components: {
        securitySchemes: {
          apiKey: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "vcx_live_…",
            description: "An organization API key, created in the dashboard or with `POST /api/v1/api-keys`.",
          },
          sessionCookie: {
            type: "apiKey",
            in: "cookie",
            name: "better-auth.session_token",
            description: "The session cookie set when a user signs in. Used by the dashboard.",
          },
        },
      },
    },
    // `staticFile: false` keeps master.m3u8, thumbnail.jpg and preview.webm in the document.
    exclude: { paths: [/^\/api\/internal(\/|$)/], staticFile: false },
  };
}

/** Build the API's OpenAPI document in-process: no server, database or Redis traffic. */
export async function buildOpenApiDocument(): Promise<OpenApiDocument> {
  const docs = new Elysia({ name: "openapi-export" }).use(openapi({ ...openApiOptions(), provider: null })).use(app);
  const response = await docs.handle(new Request(`http://localhost${SPEC_PATH}`));
  if (!response.ok) throw new Error(`OpenAPI document request failed with ${String(response.status)}`);
  return withoutTrailingSlashes((await response.json()) as OpenApiDocument);
}

/** Elysia serves `/videos` and `/videos/` alike but registers the latter; document the clean path. */
function withoutTrailingSlashes(document: OpenApiDocument): OpenApiDocument {
  const paths = Object.fromEntries(
    Object.entries(document.paths).map(([path, item]) => [path.length > 1 ? path.replace(/\/$/, "") : path, item]),
  );
  return { ...document, paths };
}
