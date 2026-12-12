import type { RedisOptions } from "ioredis";

/** The Redis settings `env.ts` validates. */
export interface RedisSettings {
  REDIS_URL?: string | undefined;
  REDIS_HOST?: string | undefined;
  REDIS_PORT?: number | undefined;
  REDIS_USERNAME?: string | undefined;
  REDIS_PASSWORD?: string | undefined;
  REDIS_TLS?: boolean | undefined;
  REDIS_DB: number;
  REDIS_COMMAND_TIMEOUT_MS?: number | undefined;
}

/** How a client behaves when Redis is away. */
export type RedisRole =
  /** BullMQ: commands wait for the connection to come back (`maxRetriesPerRequest: null` is required). */
  | "queue"
  /** Request paths (sessions, rate limits, locks): a command fails after one reconnect or the timeout. */
  | "request";

const DEFAULT_PORT = 6379;

function fromUrl(raw: string) {
  const url = new URL(raw);
  const database = url.pathname.replace(/^\/+/, "");
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : DEFAULT_PORT,
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: /^\d+$/.test(database) ? Number(database) : undefined,
    tls: url.protocol === "rediss:",
  };
}

/** ioredis options built from the validated settings. Throws when neither a URL nor a host is set. */
export function redisOptions(settings: RedisSettings, role: RedisRole = "queue"): RedisOptions {
  const url = settings.REDIS_URL ? fromUrl(settings.REDIS_URL) : undefined;
  const host = url?.host ?? settings.REDIS_HOST;
  if (!host) throw new Error("Redis is not configured: set REDIS_URL, or REDIS_HOST and REDIS_PORT");

  const username = settings.REDIS_USERNAME ?? url?.username;
  const password = settings.REDIS_PASSWORD ?? url?.password;
  const tls = settings.REDIS_TLS === true || url?.tls === true;
  return {
    host,
    port: url?.port ?? settings.REDIS_PORT ?? DEFAULT_PORT,
    ...(username ? { username } : {}),
    password,
    db: url?.db ?? settings.REDIS_DB,
    ...(tls ? { tls: {} } : {}),
    ...(role === "queue"
      ? { maxRetriesPerRequest: null }
      : {
          maxRetriesPerRequest: 1,
          commandTimeout: settings.REDIS_COMMAND_TIMEOUT_MS ?? 2000,
          // Connects on its first command, so processes that never use it (the workers) open no connection.
          lazyConnect: true,
        }),
  };
}
