import { emailSettings } from "@server/email/mailer";
import { objectStorage } from "@server/lib/object-storage";
import { DEFAULT_CHECK_TIMEOUT_MS, runCheck } from "@server/modules/health/checks";
import { STATUS_QUEUES } from "@server/modules/health/status";

import { sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { env as databaseEnv } from "@vidcastx/database/env";
import { emailQueue } from "@vidcastx/queue";
import { requestRedis } from "@vidcastx/redis";
import { env as storageEnv } from "@vidcastx/storage/env";

/** `host:port` of a connection address: never its user, password, path or query. */
export function hostOf(address: string): string | null {
  return URL.canParse(address) ? new URL(address).host || null : null;
}

/** One field of Redis `INFO`, such as `used_memory`. */
export function infoField(info: string, name: string): string | null {
  return new RegExp(String.raw`^${name}:(.*)$`, "m").exec(info)?.[1]?.trim() ?? null;
}

/** A dependency's answer and how long it took; both null when it did not answer in time. */
async function probe<T>(name: string, work: () => Promise<T>): Promise<{ latencyMs: number | null; value: T | null }> {
  const answers: T[] = [];
  const started = performance.now();
  const status = await runCheck(
    name,
    async () => {
      answers.push(await work());
    },
    DEFAULT_CHECK_TIMEOUT_MS,
  );
  const latencyMs = status === "up" ? Math.round(performance.now() - started) : null;
  return { latencyMs, value: answers[0] ?? null };
}

async function postgresDetails() {
  const answer = await probe("postgres", () =>
    db.execute<{ version: string; vector: string | null }>(sql`
      SELECT current_setting('server_version') AS version,
             (SELECT extversion FROM pg_extension WHERE extname = 'vector') AS vector`),
  );
  const row = answer.value?.rows[0];
  return {
    latencyMs: answer.latencyMs,
    version: row?.version.split(" ")[0] ?? null,
    vectorVersion: row?.vector ?? null,
    host: hostOf(databaseEnv.DATABASE_URL),
  };
}

async function redisDetails() {
  const answer = await probe("redis", () => requestRedis.info());
  const info = answer.value ?? "";
  const used = infoField(info, "used_memory");
  const { host, port } = requestRedis.options;
  return {
    latencyMs: answer.latencyMs,
    version: infoField(info, "redis_version"),
    usedMemoryBytes: used === null ? null : Number(used),
    host: host ? `${host}:${String(port)}` : null,
  };
}

async function storageDetails() {
  const answer = await probe("storage", () => objectStorage().objectExists(".vidcastx-ready-check"));
  return {
    latencyMs: answer.latencyMs,
    host: hostOf(storageEnv.S3_ENDPOINT),
    bucket: storageEnv.S3_BUCKET_NAME,
  };
}

/** The addresses the workers of each queue connect from, without ports. */
async function workerHosts(): Promise<Record<string, string[]>> {
  const entries = await Promise.all(
    [...STATUS_QUEUES, emailQueue].map(async (queue) => {
      const answer = await probe(queue.name, () => queue.getWorkers());
      const hosts = (answer.value ?? []).flatMap((worker) => {
        const address = worker.addr;
        return address ? [address.slice(0, address.lastIndexOf(":"))] : [];
      });
      return [queue.name, [...new Set(hosts)].toSorted()] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/** Versions, latencies and hosts, for the instance's administrators: no credential is ever part of it. */
export async function systemDetails() {
  const [postgres, redis, storage, workers] = await Promise.all([
    postgresDetails(),
    redisDetails(),
    storageDetails(),
    workerHosts(),
  ]);
  const { transport } = emailSettings;
  return {
    uptimeSeconds: Math.floor(process.uptime()),
    postgres,
    redis,
    storage,
    smtpHost: transport.provider === "smtp" ? `${transport.host}:${String(transport.port)}` : null,
    workers,
  };
}
