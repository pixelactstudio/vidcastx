import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, type ClientConfig } from "pg";

/**
 * The advisory lock every migration run holds. Two migrate jobs started together (several hosts, a re-run
 * Kubernetes job) then run one after the other: the second waits, finds nothing pending and exits.
 */
export const MIGRATION_LOCK_KEY = 7_340_100;

/**
 * Applies the pending migrations in `migrationsFolder`, holding {@link MIGRATION_LOCK_KEY} while it does.
 * `connection` is a URL or the migrate job's settings (`migrationPoolConfig`), whose `lock_timeout` then
 * applies to the migrations but not to the wait for another migrate job.
 */
export async function runMigrations(connection: string | ClientConfig, migrationsFolder: string): Promise<void> {
  const client = new Client(connection);
  await client.connect();
  try {
    await holdMigrationLock(client);
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}

/**
 * A session lock on the connection the migrations run on: released when it ends, even after a crash. It is
 * taken with no lock timeout (SET LOCAL ends with the transaction; the session lock outlives it), so a second
 * job waits for the first however long its migrations take.
 */
async function holdMigrationLock(client: Client): Promise<void> {
  await client.query("begin");
  try {
    await client.query("set local lock_timeout = 0");
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}
