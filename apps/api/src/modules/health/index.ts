import { timingSafeEqual } from "node:crypto";
import { Elysia, t } from "elysia";

import type { HealthChecks } from "./checks";
import type { QueueStatus } from "./status";
import { env } from "../../env";
import { maintenance } from "../../lib/maintenance";
import { parseApiRoles } from "../../lib/roles";
import { runningVersion } from "../../lib/version";
import { DEFAULT_CHECK_TIMEOUT_MS, defaultChecks, runAllChecks } from "./checks";
import { queuesStatus } from "./status";

export interface HealthOptions {
  /** A dependency that has not answered by then counts as down. */
  timeoutMs?: number;
  /** STATUS_TOKEN: the bearer token `GET /status` asks for. Unset: `/status` answers 404. */
  statusToken?: string | undefined;
  /** The queue counts `GET /status` reports. */
  queues?: () => Promise<Record<string, QueueStatus | null>>;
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
  const timeoutMs = options.timeoutMs ?? DEFAULT_CHECK_TIMEOUT_MS;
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
        const results = await runAllChecks(checks, timeoutMs);
        const body = { checks: results };
        if (Object.values(results).every((result) => result === "up")) return { status: "ok" as const, ...body };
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
