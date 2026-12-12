import { createHash } from "node:crypto";
import { z } from "zod";

import { redis } from "@vidcastx/redis";

import type { EmbeddingsProvider } from "./types";

/** How long a query's vector is reused: a typeahead or a repeated query costs one embeddings call. */
const QUERY_VECTOR_TTL_SECONDS = 10 * 60;

const Vector = z.array(z.number());

/** Same query, same model, same key: case and spacing do not matter. */
export function queryVectorKey(model: string, query: string): string {
  const normalized = query.trim().toLowerCase().replaceAll(/\s+/g, " ");
  const digest = createHash("sha256").update(`${model}\n${normalized}`).digest("hex");
  return `search:query-vector:${digest}`;
}

async function readCached(key: string): Promise<number[] | null> {
  const raw = await redis.get(key);
  if (raw === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.error("[search] A cached query vector is not JSON; embedding the query again", error);
    return null;
  }
  const parsed = Vector.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/**
 * The query's embedding, from Redis when the same query was embedded with
 * the same model in the last ten minutes, else from the provider (and then
 * cached). Null when the provider returns no vector.
 */
export async function cachedQueryVector(embeddings: EmbeddingsProvider, query: string): Promise<number[] | null> {
  const key = queryVectorKey(embeddings.model, query);
  const cached = await readCached(key);
  if (cached) return cached;
  const {
    vectors: [vector],
  } = await embeddings.embed([query]);
  if (!vector) return null;
  await redis.set(key, JSON.stringify(vector), "EX", QUERY_VECTOR_TTL_SECONDS);
  return vector;
}
