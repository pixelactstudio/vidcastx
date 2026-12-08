import { randomBytes } from "node:crypto";

import { startTestObjectStorage, S3_ENDPOINT_VARIABLE } from "./object-storage";
import { startTestPostgres, TEMPLATE_DATABASE_URL_VARIABLE } from "./postgres";
import { REDIS_HOST_VARIABLE, REDIS_PORT_VARIABLE, startTestRedis } from "./redis";

/** Identifies one test run, so runs sharing a reused container keep their databases apart. */
export const RUN_ID_VARIABLE = "TEST_RUN_ID";

export interface TestServices {
  postgres?: boolean;
  redis?: boolean;
  objectStorage?: boolean;
}

interface Started {
  publish: () => void;
  stop: () => Promise<void>;
}

async function startPostgres(runId: string): Promise<Started> {
  const postgres = await startTestPostgres(runId);
  return {
    publish: () => {
      process.env[TEMPLATE_DATABASE_URL_VARIABLE] = postgres.templateUrl;
    },
    stop: postgres.stop,
  };
}

async function startRedis(): Promise<Started> {
  const redis = await startTestRedis();
  return {
    publish: () => {
      process.env[REDIS_HOST_VARIABLE] = redis.host;
      process.env[REDIS_PORT_VARIABLE] = String(redis.port);
    },
    stop: redis.stop,
  };
}

async function startObjectStorage(): Promise<Started> {
  const storage = await startTestObjectStorage();
  return {
    publish: () => {
      process.env[S3_ENDPOINT_VARIABLE] = storage.endpoint;
    },
    stop: storage.stop,
  };
}

async function stopAll(services: Started[]): Promise<void> {
  await Promise.all(services.map((service) => service.stop()));
}

/**
 * Vitest global setup for integration tests: start the requested containers
 * once for the whole run, in parallel, and publish where they listen for every
 * test file's setup (`@vidcastx/testing/file-setup`). Returns the teardown.
 *
 * Needs only Docker. With `TESTCONTAINERS_REUSE_ENABLE=true` (never in CI) the
 * containers outlive the run and the next run reuses them.
 */
export async function startTestServices(wanted: TestServices): Promise<() => Promise<void>> {
  const runId = randomBytes(4).toString("hex");
  const starts: Promise<Started>[] = [];
  if (wanted.postgres) starts.push(startPostgres(runId));
  if (wanted.redis) starts.push(startRedis());
  if (wanted.objectStorage) starts.push(startObjectStorage());

  const results = await Promise.allSettled(starts);
  const started = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
  if (failure) {
    await stopAll(started);
    throw failure.reason;
  }

  process.env[RUN_ID_VARIABLE] = runId;
  for (const service of started) service.publish();
  return () => stopAll(started);
}
