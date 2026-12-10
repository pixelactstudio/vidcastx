import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { env } from "./env";
import { logIdleClientErrors, poolConfig } from "./pool";
import * as schema from "./schema";

/**
 * CACHE THE CONNECTION POOL
 * This prevents creating multiple connection pools during dev hot reloads.
 */
const globalForDb = globalThis as unknown as { conn: Pool | undefined };

function createPool(): Pool {
  const created = new Pool(poolConfig(env));
  logIdleClientErrors(created);
  return created;
}

const pool = globalForDb.conn ?? createPool();

if (env.NODE_ENV !== "production") {
  globalForDb.conn = pool;
}

/**
 * EXPORT THE DB CLIENT
 */
export const db = drizzle(pool, {
  schema,
  casing: "snake_case",
});
