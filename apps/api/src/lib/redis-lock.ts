import { randomUUID } from "node:crypto";

import { requestRedis } from "@vidcastx/redis";

/** The Redis commands a lock needs (a test can pass another client). */
export interface LockClient {
  set: (key: string, value: string, mode: "PX", ms: number, flag: "NX") => Promise<string | null>;
  eval: (script: string, keys: number, ...args: (string | number)[]) => Promise<unknown>;
}

/** Deletes the key only if it still holds our token: never another holder's lock. */
const RELEASE = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
/** Pushes the expiry out only if the key still holds our token. */
const EXTEND = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) else return 0 end`;

export interface LockOptions {
  client?: LockClient;
  /** How often the lock's expiry is pushed out while the task runs. Default: a third of the TTL. */
  renewEveryMs?: number;
}

/**
 * Runs `task` only if no other API instance holds the Redis lock `key`, and returns whether it ran.
 * Each acquisition stores its own random token: release and renewal compare it first (one Lua
 * script each), so an instance whose task outlived the TTL can never delete or extend the lock a
 * second instance took meanwhile. While the task runs the lock is renewed, so a long pass (a big
 * trash purge) keeps it instead of letting a second runner in.
 */
export async function runExclusive(
  key: string,
  ttlSeconds: number,
  task: () => Promise<void>,
  options: LockOptions = {},
): Promise<boolean> {
  const client = options.client ?? requestRedis;
  const ttlMs = ttlSeconds * 1000;
  const token = randomUUID();
  const acquired = await client.set(key, token, "PX", ttlMs, "NX");
  if (!acquired) return false;

  const renew = setInterval(
    () => {
      client.eval(EXTEND, 1, key, token, ttlMs).catch((error: unknown) => {
        console.error(`[lock] Could not renew ${key}`, error);
      });
    },
    options.renewEveryMs ?? Math.max(1000, Math.floor(ttlMs / 3)),
  );
  renew.unref();
  try {
    await task();
  } finally {
    clearInterval(renew);
    await client.eval(RELEASE, 1, key, token);
  }
  return true;
}
