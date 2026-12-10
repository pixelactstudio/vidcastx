import type { RedisOptions } from "ioredis";

/** The Redis settings `env.ts` validates. */
export interface RedisSettings {
  REDIS_HOST: string;
  REDIS_PORT: number;
  REDIS_PASSWORD?: string | undefined;
  REDIS_DB: number;
}

/** ioredis options for the shared client, built from the validated settings. */
export function redisOptions(settings: RedisSettings): RedisOptions {
  return {
    host: settings.REDIS_HOST,
    port: settings.REDIS_PORT,
    password: settings.REDIS_PASSWORD,
    db: settings.REDIS_DB,
    maxRetriesPerRequest: null,
  };
}
