import { createHash, randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, Pool } from "pg";

import { isContainerReuseEnabled } from "./container-reuse";
import { assertTestDatabase, quoteIdentifier, TEST_DATABASE_SUFFIX, withDatabaseName } from "./database";

/** The image `docker-compose.yml` runs: Postgres 16 with pgvector. */
export const POSTGRES_IMAGE = "pgvector/pgvector:pg16";
export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../database/drizzle", import.meta.url));

/** Published by the global setup for every test file's setup. */
export const TEMPLATE_DATABASE_URL_VARIABLE = "TEST_POSTGRES_TEMPLATE_URL";

// Durability is pointless for throwaway data; parallel files each hold a pool of connections.
const SERVER_SETTINGS = ["fsync=off", "synchronous_commit=off", "full_page_writes=off", "max_connections=1000"];
const TEMPLATE_LOCK_KEY = 7_340_022;
const CLONE_LOCK_KEY = 7_340_021;
const HASH_LENGTH = 16;
const NAME_PREFIX = "vidcastx";

export interface StartedTestPostgres {
  /** Connection URL of the migrated template database. */
  templateUrl: string;
  /** Drop this run's databases, then stop the container unless it is reused. */
  stop: () => Promise<void>;
}

function migrationFiles(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)))
    .toSorted();
}

/** A short hash of every migration file, so a reused server rebuilds its template when they change. */
export function migrationsHash(folder = MIGRATIONS_FOLDER): string {
  const hash = createHash("sha256");
  for (const file of migrationFiles(folder)) {
    hash
      .update(file)
      .update("\0")
      .update(readFileSync(path.join(folder, file)))
      .update("\0");
  }
  return hash.digest("hex").slice(0, HASH_LENGTH);
}

export function templateDatabaseName(hash: string): string {
  return `${NAME_PREFIX}_template_${hash}`;
}

/** A database for one test file of one run: unique, and ending in `_test`. */
export function fileDatabaseName(runId: string): string {
  return `${NAME_PREFIX}_${runId}_${randomBytes(4).toString("hex")}${TEST_DATABASE_SUFFIX}`;
}

function databaseNameOf(url: string): string {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

async function withAdminClient<T>(serverUrl: string, run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: withDatabaseName(serverUrl, "postgres") });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

async function databaseExists(client: Client, name: string): Promise<boolean> {
  const result = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
  return result.rowCount !== 0;
}

async function migrateDatabase(url: string): Promise<void> {
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await pool.end();
  }
}

/** Build the migrated template once per migrations hash; concurrent runs on a reused server wait on a lock. */
async function ensureTemplate(serverUrl: string, templateName: string): Promise<void> {
  await withAdminClient(serverUrl, async (client) => {
    await client.query("SELECT pg_advisory_lock($1)", [TEMPLATE_LOCK_KEY]);
    if (await databaseExists(client, templateName)) return;
    const building = `${templateName}_building`;
    await client.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(building)}`);
    await client.query(`CREATE DATABASE ${quoteIdentifier(building)}`);
    await migrateDatabase(withDatabaseName(serverUrl, building));
    await client.query(`ALTER DATABASE ${quoteIdentifier(building)} RENAME TO ${quoteIdentifier(templateName)}`);
  });
}

async function dropRunDatabases(serverUrl: string, runId: string): Promise<void> {
  await withAdminClient(serverUrl, async (client) => {
    const result = await client.query<{ datname: string }>(
      "SELECT datname FROM pg_database WHERE starts_with(datname, $1)",
      [`${NAME_PREFIX}_${runId}_`],
    );
    for (const { datname } of result.rows) {
      await client.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(datname)} WITH (FORCE)`);
    }
  });
}

/** Start Postgres with pgvector and migrate a template database every test file clones. */
export async function startTestPostgres(runId: string): Promise<StartedTestPostgres> {
  const reuse = isContainerReuseEnabled();
  const definition = new PostgreSqlContainer(POSTGRES_IMAGE).withCommand([
    "postgres",
    ...SERVER_SETTINGS.flatMap((setting) => ["-c", setting]),
  ]);
  const container = await (reuse ? definition.withReuse() : definition).start();
  const serverUrl = container.getConnectionUri();
  const templateName = templateDatabaseName(migrationsHash());
  try {
    await ensureTemplate(serverUrl, templateName);
  } catch (error) {
    if (!reuse) await container.stop();
    throw error;
  }
  return {
    templateUrl: withDatabaseName(serverUrl, templateName),
    stop: async () => {
      await dropRunDatabases(serverUrl, runId);
      if (!reuse) await container.stop();
    },
  };
}

/**
 * Clone the template into a fresh database for one test file and return its URL.
 * `CREATE DATABASE … TEMPLATE` fails while another clone reads the template, so clones queue on a lock.
 */
export async function cloneTemplateDatabase(templateUrl: string, runId: string): Promise<string> {
  const name = fileDatabaseName(runId);
  assertTestDatabase(name);
  await withAdminClient(templateUrl, async (client) => {
    await client.query("SELECT pg_advisory_lock($1)", [CLONE_LOCK_KEY]);
    await client.query(
      `CREATE DATABASE ${quoteIdentifier(name)} TEMPLATE ${quoteIdentifier(databaseNameOf(templateUrl))}`,
    );
  });
  return withDatabaseName(templateUrl, name);
}
