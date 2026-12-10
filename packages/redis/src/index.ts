import { Redis } from "ioredis";

import { env } from "./env";
import { redisOptions } from "./options";

const globalForRedis = globalThis as unknown as { redis: Redis | undefined };

const createRedisClient = () => {
  const client = new Redis(redisOptions(env));

  client.on("error", (err) => {
    console.error("[Redis] Connection Error:", err);
  });

  return client;
};

export const redis = globalForRedis.redis ?? createRedisClient();

if (env.NODE_ENV !== "production") {
  globalForRedis.redis = redis;
}
