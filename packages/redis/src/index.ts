import { Redis } from "ioredis";

import type { RedisRole } from "./options";
import { env, envValidationSkipped } from "./env";
import { redisOptions } from "./options";

const globalForRedis = globalThis as unknown as { redis: Redis | undefined; requestRedis: Redis | undefined };

const createRedisClient = (role: RedisRole) => {
  const client = envValidationSkipped ? new Redis({ lazyConnect: true }) : new Redis(redisOptions(env, role));

  client.on("error", (err) => {
    console.error(`[Redis] Connection error (${role} client):`, err);
  });

  return client;
};

/** The queue connection (BullMQ): commands wait while Redis is away. */
export const redis = globalForRedis.redis ?? createRedisClient("queue");

/**
 * For commands on a request path (sessions, rate limits, locks, health): fails within
 * REDIS_COMMAND_TIMEOUT_MS when Redis is away, so a request answers an error instead of hanging.
 */
export const requestRedis = globalForRedis.requestRedis ?? createRedisClient("request");

if (env.NODE_ENV !== "production") {
  globalForRedis.redis = redis;
  globalForRedis.requestRedis = requestRedis;
}
