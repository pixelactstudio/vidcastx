import type { Document } from "fumadocs-openapi";
import { createOpenAPIPage } from "fumadocs-openapi/ui";

function isOpenAPIDocument(value: unknown): value is Document {
  return typeof value === "object" && value !== null && "openapi" in value && "paths" in value;
}

/**
 * Every install has its own address, so the playground asks the reader for theirs. The API's document names no
 * server: its own reference sends requests to wherever it is served from.
 */
const SERVERS: Document["servers"] = [
  {
    url: "{origin}",
    description: "Your VidcastX API",
    variables: {
      origin: { default: "http://localhost:4001", description: "The address your API answers on, its API_PUBLIC_URL." },
    },
  },
];

/** The document every API page renders from, in a chunk of its own that loads with the first API page. */
async function loadDocument(): Promise<Document> {
  const { default: document } = await import("../../content/openapi.json");
  if (!isOpenAPIDocument(document)) throw new TypeError("content/openapi.json is not an OpenAPI document");
  return { ...document, servers: SERVERS };
}

export const OpenAPIPage = createOpenAPIPage({
  loadDocument,
  // The playground sends requests to the reader's own install: the server URL is a variable they fill in.
  playground: { enabled: true },
});
