import type { Pool } from "pg";

/** Every database a test touches ends in this suffix; the helpers below refuse any other. */
export const TEST_DATABASE_SUFFIX = "_test";

export function assertTestDatabase(name: string): void {
  if (!name.endsWith(TEST_DATABASE_SUFFIX)) {
    throw new Error(`Refusing to touch database "${name}": test databases must end in "${TEST_DATABASE_SUFFIX}"`);
  }
}

/** Quote a Postgres identifier (database names cannot be query parameters). */
export function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

/** The same server URL pointing at another database. */
export function withDatabaseName(url: string, name: string): string {
  const renamed = new URL(url);
  renamed.pathname = `/${encodeURIComponent(name)}`;
  return renamed.toString();
}

/**
 * Empty every table in the `public` schema of the connected test database.
 * Intentional full-table wipe: used only between tests, and it refuses to
 * run against any database whose name does not end in `_test`.
 */
export async function truncateAllTables(pool: Pick<Pool, "query">): Promise<void> {
  const current = await pool.query<{ name: string }>("SELECT current_database() AS name");
  assertTestDatabase(current.rows[0]?.name ?? "");

  const tables = await pool.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  if (tables.rows.length === 0) return;
  const list = tables.rows.map((row) => `"public".${quoteIdentifier(row.tablename)}`).join(", ");
  await pool.query(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}
