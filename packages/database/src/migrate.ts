/**
 * Applies pending migrations and exits. This is the production counterpart of
 * `drizzle-kit migrate`: it needs no dev tooling, so the API image bundles it as `migrate`
 * and a one-shot container runs it before the API starts.
 */
import { fileURLToPath } from "node:url";

import { env } from "./env";
import { migrationPoolConfig } from "./pool";
import { runMigrations } from "./run-migrations";

const migrationsFolder = env.MIGRATIONS_FOLDER ?? fileURLToPath(new URL("../drizzle", import.meta.url));

try {
  console.warn(`[migrate] applying migrations from ${migrationsFolder}`);
  await runMigrations(migrationPoolConfig(env), migrationsFolder);
  console.warn("[migrate] database is up to date");
} catch (error) {
  console.error("[migrate] failed", error);
  process.exitCode = 1;
}
