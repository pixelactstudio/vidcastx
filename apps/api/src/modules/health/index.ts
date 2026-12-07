import { Elysia, t } from "elysia";

import { sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { redis } from "@vidcastx/redis";

type Check = () => Promise<unknown>;

export interface HealthChecks {
  postgres: Check;
  redis: Check;
}

export interface HealthOptions {
  /** A dependency that has not answered by then counts as down. */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 2000;

const defaultChecks: HealthChecks = {
  postgres: () => db.execute(sql`select 1`),
  redis: () => redis.ping(),
};

type Status = "up" | "down";

async function runCheck(name: string, check: Check, timeoutMs: number): Promise<Status> {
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

const LivenessResponse = t.Object({ status: t.Literal("ok") });
const DependencyStatus = t.UnionEnum(["up", "down"]);
const ReadinessResponse = t.Object({
  status: t.UnionEnum(["ok", "unavailable"]),
  checks: t.Object({ postgres: DependencyStatus, redis: DependencyStatus }),
});

/**
 * Probe endpoints for load balancers and orchestrators. Not part of the public API:
 * hidden from the OpenAPI document and served outside `/api`.
 *
 * - `GET /health`: liveness. The process answers; no dependency is touched.
 * - `GET /ready`: readiness. Postgres and Redis both answer, else 503.
 */
export function createHealthController(checks: HealthChecks = defaultChecks, options: HealthOptions = {}) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return new Elysia({ name: "health-controller" })
    .get(
      "/health",
      function liveness() {
        return { status: "ok" as const };
      },
      { detail: { hide: true }, response: { 200: LivenessResponse } },
    )
    .get(
      "/ready",
      async function readiness({ status }) {
        const [postgres, redisStatus] = await Promise.all([
          runCheck("postgres", checks.postgres, timeoutMs),
          runCheck("redis", checks.redis, timeoutMs),
        ]);
        const body = { checks: { postgres, redis: redisStatus } };
        if (postgres === "up" && redisStatus === "up") return { status: "ok" as const, ...body };
        return status(503, { status: "unavailable" as const, ...body });
      },
      { detail: { hide: true }, response: { 200: ReadinessResponse, 503: ReadinessResponse } },
    );
}

export const healthController = createHealthController();
