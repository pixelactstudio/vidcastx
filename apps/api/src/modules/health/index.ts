import { timingSafeEqual } from "node:crypto";
import { Elysia, t } from "elysia";

import { sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { requestRedis } from "@vidcastx/redis";

import type { QueueStatus } from "./status";
import { env } from "../../env";
import { maintenance } from "../../lib/maintenance";
import { objectStorage } from "../../lib/object-storage";
import { parseApiRoles } from "../../lib/roles";
import { runningVersion } from "../../lib/version";
import { queuesStatus } from "./status";

type Check = () => Promise<unknown>;

export interface HealthChecks {
  postgres: Check;
  redis: Check;
  storage: Check;
}

export interface HealthOptions {
  /** A dependency that has not answered by then counts as down. */
  timeoutMs?: number;
  /** STATUS_TOKEN: the bearer token `GET /status` asks for. Unset: `/status` answers 404. */
  statusToken?: string | undefined;
  /** The queue counts `GET /status` reports. */
  queues?: () => Promise<Record<string, QueueStatus | null>>;
}

const DEFAULT_TIMEOUT_MS = 2000;

/** A key that never exists: a HEAD on it proves the bucket answers and the credentials work (404, not 403). */
const STORAGE_PROBE_KEY = ".vidcastx-ready-check";

const defaultChecks: HealthChecks = {
  postgres: () => db.execute(sql`select 1`),
  redis: () => requestRedis.ping(),
  storage: () => objectStorage().objectExists(STORAGE_PROBE_KEY),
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

function tokenMatches(header: string | null, token: string): boolean {
  const presented = Buffer.from(header?.replace(/^Bearer\s+/i, "") ?? "");
  const expected = Buffer.from(token);
  return presented.length === expected.length && timingSafeEqual(presented, expected);
}

const VersionFields = {
  version: t.String(),
  revision: t.Nullable(t.String()),
};
const LivenessResponse = t.Object({
  status: t.Literal("ok"),
  ...VersionFields,
  maintenance: t.UnionEnum(["off", "read-only"]),
});
const VersionResponse = t.Object(VersionFields);
const DependencyStatus = t.UnionEnum(["up", "down"]);
const ReadinessResponse = t.Object({
  status: t.UnionEnum(["ok", "unavailable"]),
  checks: t.Object({ postgres: DependencyStatus, redis: DependencyStatus, storage: DependencyStatus }),
});
const QueueStatusSchema = t.Nullable(
  t.Object({ waiting: t.Number(), active: t.Number(), delayed: t.Number(), failed: t.Number(), workers: t.Number() }),
);
const StatusResponse = t.Object({
  ...VersionFields,
  maintenance: t.UnionEnum(["off", "read-only"]),
  roles: t.Array(t.String()),
  queues: t.Record(t.String(), QueueStatusSchema),
});
const NotFound = t.Object({ error: t.String() });

/**
 * Probe endpoints for load balancers, orchestrators and operators. Not part of the public API:
 * hidden from the OpenAPI document and served outside `/api`.
 *
 * - `GET /health`: liveness. The process answers, with its version; no dependency is touched.
 * - `GET /version`: the release and commit this process runs.
 * - `GET /ready`: readiness. Postgres, Redis and object storage all answer, else 503.
 * - `GET /status`: with `Authorization: Bearer <STATUS_TOKEN>`, each job queue's waiting, active,
 *   delayed and failed jobs and its connected workers. 404 without STATUS_TOKEN set.
 */
export function createHealthController(checks: HealthChecks = defaultChecks, options: HealthOptions = {}) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const statusToken = options.statusToken;
  const queues = options.queues ?? (() => queuesStatus());
  return new Elysia({ name: "health-controller" })
    .get(
      "/health",
      function liveness() {
        return { status: "ok" as const, ...runningVersion, maintenance: maintenance.mode };
      },
      { detail: { hide: true }, response: { 200: LivenessResponse } },
    )
    .get(
      "/version",
      function version() {
        return runningVersion;
      },
      { detail: { hide: true }, response: { 200: VersionResponse } },
    )
    .get(
      "/ready",
      async function readiness({ status }) {
        const [postgres, redisStatus, storage] = await Promise.all([
          runCheck("postgres", checks.postgres, timeoutMs),
          runCheck("redis", checks.redis, timeoutMs),
          runCheck("storage", checks.storage, timeoutMs),
        ]);
        const body = { checks: { postgres, redis: redisStatus, storage } };
        if (postgres === "up" && redisStatus === "up" && storage === "up") return { status: "ok" as const, ...body };
        return status(503, { status: "unavailable" as const, ...body });
      },
      { detail: { hide: true }, response: { 200: ReadinessResponse, 503: ReadinessResponse } },
    )
    .get(
      "/status",
      async function operatorStatus({ request, status }) {
        if (!statusToken || !tokenMatches(request.headers.get("authorization"), statusToken)) {
          return status(404, { error: "Endpoint not found" });
        }
        return {
          ...runningVersion,
          maintenance: maintenance.mode,
          roles: [...(parseApiRoles(env.API_ROLES) ?? [])],
          queues: await queues(),
        };
      },
      { detail: { hide: true }, response: { 200: StatusResponse, 404: NotFound } },
    );
}

export const healthController = createHealthController(defaultChecks, { statusToken: env.STATUS_TOKEN });
