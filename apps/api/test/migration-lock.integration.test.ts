/**
 * The migrate job holds an advisory lock (OPS-20): a second migrate run waits for the first instead of racing it.
 * The test file's database is already migrated, so each run finds nothing pending.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { env } from "@vidcastx/database/env";
import { MIGRATION_LOCK_KEY, runMigrations } from "@vidcastx/database/run-migrations";

const migrationsFolder = fileURLToPath(new URL("../../../packages/database/drizzle", import.meta.url));

describe("runMigrations", () => {
  it("waits while another run holds the migration lock", async () => {
    let finished = false;
    let run: Promise<void> | undefined;
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${MIGRATION_LOCK_KEY})`);
      run = runMigrations(env.DATABASE_URL, migrationsFolder).then(() => {
        finished = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 1000));
      expect(finished).toBe(false);
    });
    // Committing the transaction released the lock: the run goes ahead.
    await run;
    expect(finished).toBe(true);
  });

  it("releases the lock when it is done, so the next run goes ahead", async () => {
    await runMigrations(env.DATABASE_URL, migrationsFolder);
    await runMigrations(env.DATABASE_URL, migrationsFolder);
    const [row] = (
      await db.execute<{ locked: boolean }>(sql`select pg_try_advisory_xact_lock(${MIGRATION_LOCK_KEY}) as locked`)
    ).rows;
    expect(row?.locked).toBe(true);
  });
});
