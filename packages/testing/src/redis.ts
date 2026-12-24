import { Redis } from "ioredis";
import { GenericContainer, Wait } from "testcontainers";

import { isContainerReuseEnabled } from "./container-reuse";

/** The image `docker-compose.yml` runs. */
export const REDIS_IMAGE = "redis:7-alpine";
const REDIS_PORT = 6379;
/** Database 0 holds the counter; every test file gets one of the others. */
export const REDIS_DATABASES = 1024;
const COUNTER_KEY = "vidcastx:test:next-database";

export const REDIS_HOST_VARIABLE = "TEST_REDIS_HOST";
export const REDIS_PORT_VARIABLE = "TEST_REDIS_PORT";

export interface StartedTestRedis {
  host: string;
  port: number;
  stop: () => Promise<void>;
}

/** Start Redis 7 with enough logical databases to give each test file its own. */
export async function startTestRedis(): Promise<StartedTestRedis> {
  const reuse = isContainerReuseEnabled();
  const definition = new GenericContainer(REDIS_IMAGE)
    .withCommand(["redis-server", "--databases", String(REDIS_DATABASES), "--save", "", "--appendonly", "no"])
    .withExposedPorts(REDIS_PORT)
    .withWaitStrategy(Wait.forLogMessage("Ready to accept connections"));
  const container = await (reuse ? definition.withReuse() : definition).start();
  return {
    host: container.getHost(),
    port: container.getMappedPort(REDIS_PORT),
    stop: async () => {
      if (!reuse) await container.stop();
    },
  };
}

/** Map the n-th claim (1-based) onto databases 1…REDIS_DATABASES-1, wrapping around. */
export function databaseForClaim(claim: number): number {
  return ((claim - 1) % (REDIS_DATABASES - 1)) + 1;
}

/**
 * Claim an empty logical database for one test file. The counter is atomic, so
 * files and runs sharing a server never get the same database at the same time.
 */
export async function claimRedisDatabase(host: string, port: number): Promise<number> {
  const client = new Redis({ host, port, lazyConnect: true, maxRetriesPerRequest: 3 });
  await client.connect();
  try {
    const database = databaseForClaim(await client.incr(COUNTER_KEY));
    await client.select(database);
    await client.flushdb();
    return database;
  } finally {
    await client.quit();
  }
}

/** The Redis database the file setup claimed for the current test file. */
export function fileRedisConnection(): { host: string; port: number; db: number } {
  const host = process.env.REDIS_HOST;
  const port = process.env.REDIS_PORT;
  const db = process.env.REDIS_DB;
  if (!host || !port || !db) {
    throw new Error("No Redis for this file: start Redis in the global setup and list @vidcastx/testing/file-setup.");
  }
  return { host, port: Number(port), db: Number(db) };
}
