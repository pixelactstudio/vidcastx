import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { MockInstance } from "vitest";
import { pushSchema } from "drizzle-kit/api";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { quoteIdentifier, withDatabaseName } from "@vidcastx/testing/database";

import * as schema from "../src/schema";

const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url));

const JournalSchema = z.object({
  version: z.string(),
  dialect: z.string(),
  entries: z.array(z.object({ idx: z.number(), tag: z.string() }).loose()),
});

/** This file's own database (cloned from the migrated template) names the server and the run. */
const fileDatabaseUrl = process.env.DATABASE_URL ?? "";
const baseName = decodeURIComponent(new URL(fileDatabaseUrl).pathname.slice(1)).replace(/_test$/, "");

let databaseCounter = 0;
const pools: Pool[] = [];
const scratchFolders: string[] = [];

/** Create a database with nothing in it. Its name keeps the run's prefix, so the run's teardown drops it. */
async function createEmptyDatabase(): Promise<string> {
  databaseCounter += 1;
  const name = `${baseName}_empty${String(databaseCounter)}_test`;
  const admin = new Client({ connectionString: withDatabaseName(fileDatabaseUrl, "postgres") });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${quoteIdentifier(name)}`);
  } finally {
    await admin.end();
  }
  return withDatabaseName(fileDatabaseUrl, name);
}

function connect(url: string) {
  const pool = new Pool({ connectionString: url, max: 1 });
  pools.push(pool);
  return { pool, db: drizzle(pool) };
}

async function readJournal() {
  return JournalSchema.parse(JSON.parse(await readFile(path.join(MIGRATIONS, "meta", "_journal.json"), "utf8")));
}

/** A copy of the migrations folder that holds only the first `count` migrations. */
async function firstMigrations(count: number): Promise<string> {
  const journal = await readJournal();
  const kept = journal.entries.slice(0, count);
  const folder = await mkdtemp(path.join(tmpdir(), "vidcastx-migrations-"));
  scratchFolders.push(folder);
  await cp(path.join(MIGRATIONS, "meta"), path.join(folder, "meta"), { recursive: true });
  await writeFile(path.join(folder, "meta", "_journal.json"), JSON.stringify({ ...journal, entries: kept }));
  for (const entry of kept) await cp(path.join(MIGRATIONS, `${entry.tag}.sql`), path.join(folder, `${entry.tag}.sql`));
  return folder;
}

async function appliedMigrations(pool: Pool): Promise<number> {
  const result = await pool.query<{ count: string }>("SELECT count(*) AS count FROM drizzle.__drizzle_migrations");
  return Number(result.rows[0]?.count);
}

async function tableNames(pool: Pool): Promise<string[]> {
  const result = await pool.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  );
  return result.rows.map((row) => row.tablename);
}

afterEach(async () => {
  await Promise.all(pools.splice(0).map((pool) => pool.end()));
  await Promise.all(scratchFolders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});

describe("replaying the migrations on an empty database", () => {
  it("applies each migration on top of the ones before it", async () => {
    const journal = await readJournal();
    const { pool, db } = connect(await createEmptyDatabase());
    expect(await tableNames(pool)).toEqual([]);

    for (let applied = 1; applied <= journal.entries.length; applied += 1) {
      await migrate(db, { migrationsFolder: await firstMigrations(applied) });
      expect(await appliedMigrations(pool)).toBe(applied);
    }
  });

  it("creates the tables the application is written against", async () => {
    const { pool, db } = connect(await createEmptyDatabase());

    await migrate(db, { migrationsFolder: MIGRATIONS });

    const tables = await tableNames(pool);
    expect(tables).toEqual(
      expect.arrayContaining(["user", "session", "organization", "member", "video", "asset", "folder", "api_key"]),
    );
    expect(tables.some((name) => name.startsWith("webhook"))).toBe(true);
    const vector = await pool.query("SELECT 1 FROM pg_extension WHERE extname = 'vector'");
    expect(vector.rowCount).toBe(1);
  });

  it("does nothing when run again", async () => {
    const { pool, db } = connect(await createEmptyDatabase());
    await migrate(db, { migrationsFolder: MIGRATIONS });
    const before = { tables: await tableNames(pool), applied: await appliedMigrations(pool) };

    await migrate(db, { migrationsFolder: MIGRATIONS });

    expect({ tables: await tableNames(pool), applied: await appliedMigrations(pool) }).toEqual(before);
  });
});

describe("the schema after the migrations", () => {
  it("is the current schema: the database needs no change to match the code", async () => {
    const { db } = connect(await createEmptyDatabase());
    await migrate(db, { migrationsFolder: MIGRATIONS });

    const pending = await pushSchema(schema, db);

    // drizzle-kit reads the `'{}'::text[]` default of `webhook.events` back from Postgres in another spelling
    // and reports it as a change on every run, though migration 0009 and the schema define the same default.
    const knownFalsePositive = `ALTER TABLE "webhook" ALTER COLUMN "events" SET DEFAULT '{}'::text[];`;
    expect(pending.statementsToExecute.filter((statement) => statement !== knownFalsePositive)).toEqual([]);
  });
});

describe("the production migration script", () => {
  let warn: MockInstance<Console["warn"]>;
  let error: MockInstance<Console["error"]>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    warn.mockRestore();
    error.mockRestore();
    process.exitCode = undefined;
  });

  it("brings an empty database up to date and reports it", async () => {
    const url = await createEmptyDatabase();
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("MIGRATIONS_FOLDER", "");

    await import("../src/migrate");

    expect(warn).toHaveBeenLastCalledWith("[migrate] database is up to date");
    expect(process.exitCode).toBeUndefined();
    const { pool } = connect(url);
    expect(await appliedMigrations(pool)).toBe((await readJournal()).entries.length);
  });

  it("fails with a non-zero exit code when a migration cannot be applied", async () => {
    const url = await createEmptyDatabase();
    const broken = await firstMigrations(1);
    await writeFile(path.join(broken, "0000_enable_extensions.sql"), "THIS IS NOT SQL;");
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("MIGRATIONS_FOLDER", broken);

    await import("../src/migrate");

    expect(process.exitCode).toBe(1);
    expect(error).toHaveBeenCalledWith("[migrate] failed", expect.any(Error));
    expect(warn).not.toHaveBeenCalledWith("[migrate] database is up to date");
  });
});
