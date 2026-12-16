import { readFile } from "node:fs/promises";
import { createFileRoute } from "@tanstack/react-router";

import { OPENAPI_DOCUMENT } from "#docs/lib/openapi";

// The API's OpenAPI document as a file, for code generators and API clients.
export const Route = createFileRoute("/openapi.json")({
  server: {
    handlers: {
      GET: async () =>
        new Response(await readFile(OPENAPI_DOCUMENT, "utf8"), {
          headers: { "Content-Type": "application/json; charset=utf-8" },
        }),
    },
  },
});
