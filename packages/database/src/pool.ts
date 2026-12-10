import type { PoolConfig } from "pg";

/** The pool settings `env.ts` validates. */
export interface PoolSettings {
  DATABASE_URL: string;
  DATABASE_POOL_MAX: number;
  DATABASE_STATEMENT_TIMEOUT_MS: number;
  DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS: number;
}

/**
 * The application pool: bounded, and every connection carries a statement and an
 * idle-in-transaction timeout, so a runaway query or a forgotten transaction cannot hold
 * connections and locks forever. A value of 0 leaves that limit off.
 */
export function poolConfig(settings: PoolSettings): PoolConfig {
  return {
    connectionString: settings.DATABASE_URL,
    max: settings.DATABASE_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(settings.DATABASE_STATEMENT_TIMEOUT_MS > 0
      ? { statement_timeout: settings.DATABASE_STATEMENT_TIMEOUT_MS }
      : {}),
    ...(settings.DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS > 0
      ? { idle_in_transaction_session_timeout: settings.DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS }
      : {}),
  };
}

/** The migrate job's connection settings. */
export interface MigrationPoolSettings {
  DATABASE_URL: string;
  MIGRATIONS_LOCK_TIMEOUT_MS: number;
}

/**
 * The migrate job's single connection. Other processes may still be running during an upgrade (API
 * replicas, workers, live nodes), so a migration that needs a table lock gives up after
 * MIGRATIONS_LOCK_TIMEOUT_MS instead of queueing every other query on that table behind it; the job
 * fails, nothing is applied (drizzle runs the pending migrations in one transaction), and it can run again. No
 * statement timeout: building an index on a large table may take long.
 */
export function migrationPoolConfig(settings: MigrationPoolSettings): PoolConfig {
  return {
    connectionString: settings.DATABASE_URL,
    max: 1,
    ...(settings.MIGRATIONS_LOCK_TIMEOUT_MS > 0 ? { lock_timeout: settings.MIGRATIONS_LOCK_TIMEOUT_MS } : {}),
  };
}

/**
 * An idle client whose connection dies (Postgres restarted, a failover, a network blip) makes the
 * pool emit `error`; without a listener that error would crash the process. The pool drops the
 * broken client and opens a new one on the next query, so logging is all there is to do.
 */
export function logIdleClientErrors(pool: { on: (event: "error", listener: (error: Error) => void) => unknown }): void {
  pool.on("error", (error) => {
    console.error("[db] An idle Postgres connection failed; the pool replaces it", error);
  });
}
