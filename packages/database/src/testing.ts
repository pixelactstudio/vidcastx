import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/**
 * Test-database helpers. Only test setup code imports this module; it never
 * reads env vars so it can run before any app `env.ts` is evaluated.
 */

const TEST_DB_SUFFIX = "_test";
const MIGRATIONS_FOLDER = fileURLToPath(new URL("../drizzle", import.meta.url));

/** Rewrite a Postgres URL so it points at the `<name>_test` database. */
export function toTestDatabaseUrl(url: string): string {
  const parsed = new URL(url);
  const name = parsed.pathname.replace(/^\//, "");
  if (!name.endsWith(TEST_DB_SUFFIX)) parsed.pathname = `/${name}${TEST_DB_SUFFIX}`;
  return parsed.toString();
}

function assertTestDatabase(name: string): void {
  if (!name.endsWith(TEST_DB_SUFFIX)) {
    throw new Error(`Refusing to touch database "${name}": test databases must end in "${TEST_DB_SUFFIX}"`);
  }
}

/** Create the test database if it does not exist, then apply every migration. */
export async function prepareTestDatabase(url: string): Promise<void> {
  const target = new URL(url);
  const name = target.pathname.replace(/^\//, "");
  assertTestDatabase(name);

  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = new Pool({ connectionString: adminUrl.toString(), max: 1 });
  try {
    const existing = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (existing.rowCount === 0) {
      // Identifiers cannot be parameterised; the name was validated above.
      await admin.query(`CREATE DATABASE "${name.replaceAll('"', '""')}"`);
    }
  } finally {
    await admin.end();
  }

  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await pool.end();
  }
}

/**
 * Empty every table in the `public` schema of the connected test database.
 * Intentional full-table wipe: used only between tests, and it refuses to
 * run against any database whose name does not end in `_test`.
 */
export async function truncateAllTables(pool: Pick<Pool, "query">): Promise<void> {
  const current = await pool.query<{ name: string }>("SELECT current_database() AS name");
  const name = current.rows[0]?.name ?? "";
  assertTestDatabase(name);

  const tables = await pool.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  if (tables.rows.length === 0) return;
  const list = tables.rows.map((r) => `"public"."${r.tablename.replaceAll('"', '""')}"`).join(", ");
  await pool.query(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}
