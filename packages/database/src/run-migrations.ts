import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

/**
 * The advisory lock every migration run holds. Two migrate jobs started together (several hosts, a re-run
 * Kubernetes job) then run one after the other: the second waits, finds nothing pending and exits.
 */
export const MIGRATION_LOCK_KEY = 7_340_100;

/** Applies the pending migrations in `migrationsFolder`, holding {@link MIGRATION_LOCK_KEY} while it does. */
export async function runMigrations(connectionString: string, migrationsFolder: string): Promise<void> {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    // A session lock on the connection the migrations run on: released when it ends, even after a crash.
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}
