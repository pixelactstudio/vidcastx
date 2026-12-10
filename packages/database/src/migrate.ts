/**
 * Applies pending migrations and exits. This is the production counterpart of
 * `drizzle-kit migrate`: it needs no dev tooling, so the API image bundles it as `migrate`
 * and a one-shot container runs it before the API starts.
 */
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { env } from "./env";
import { migrationPoolConfig } from "./pool";

const migrationsFolder = env.MIGRATIONS_FOLDER ?? fileURLToPath(new URL("../drizzle", import.meta.url));

const pool = new Pool(migrationPoolConfig(env));

try {
  console.warn(`[migrate] applying migrations from ${migrationsFolder}`);
  await migrate(drizzle(pool), { migrationsFolder });
  console.warn("[migrate] database is up to date");
} catch (error) {
  console.error("[migrate] failed", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
