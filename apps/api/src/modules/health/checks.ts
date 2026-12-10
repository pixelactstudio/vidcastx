import { sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { requestRedis } from "@vidcastx/redis";

import { objectStorage } from "../../lib/object-storage";

type Check = () => Promise<unknown>;

export interface HealthChecks {
  postgres: Check;
  redis: Check;
  storage: Check;
}

export type DependencyStatus = "up" | "down";

/** A key that never exists: a HEAD on it proves the bucket answers and the credentials work (404, not 403). */
const STORAGE_PROBE_KEY = ".vidcastx-ready-check";

export const DEFAULT_CHECK_TIMEOUT_MS = 2000;

export const defaultChecks: HealthChecks = {
  postgres: () => db.execute(sql`select 1`),
  redis: () => requestRedis.ping(),
  storage: () => objectStorage().objectExists(STORAGE_PROBE_KEY),
};

/** Runs one check; a failure or no answer within `timeoutMs` is `down`, with the cause in the server log. */
export async function runCheck(name: string, check: Check, timeoutMs: number): Promise<DependencyStatus> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`no answer within ${String(timeoutMs)}ms`));
    }, timeoutMs);
  });
  try {
    await Promise.race([check(), timeout]);
    return "up";
  } catch (error) {
    // The cause stays in the server log; the response only says which dependency is down.
    console.error(`[ready] ${name} check failed`, error);
    return "down";
  } finally {
    clearTimeout(timer);
  }
}

/** Postgres, Redis and object storage, checked at once. */
export async function runAllChecks(
  checks: HealthChecks = defaultChecks,
  timeoutMs = DEFAULT_CHECK_TIMEOUT_MS,
): Promise<Record<keyof HealthChecks, DependencyStatus>> {
  const [postgres, redis, storage] = await Promise.all([
    runCheck("postgres", checks.postgres, timeoutMs),
    runCheck("redis", checks.redis, timeoutMs),
    runCheck("storage", checks.storage, timeoutMs),
  ]);
  return { postgres, redis, storage };
}
