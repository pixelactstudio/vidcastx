import { describe, expect, it } from "vitest";

import { redisOptions } from "@vidcastx/redis/options";

const base = { REDIS_HOST: "redis", REDIS_PORT: 6379, REDIS_DB: 0 };

describe("redisOptions (OPS-05)", () => {
  it("connects from a rediss:// URL with TLS, an ACL user and a database", () => {
    const options = redisOptions({
      ...base,
      REDIS_HOST: undefined,
      REDIS_PORT: undefined,
      REDIS_URL: "rediss://vidcastx:s3cret@cache.example.com:6380/3",
    });

    expect(options).toMatchObject({
      host: "cache.example.com",
      port: 6380,
      username: "vidcastx",
      password: "s3cret",
      db: 3,
      tls: {},
    });
  });

  it("turns TLS on and sends an ACL user with host and port settings", () => {
    const options = redisOptions({ ...base, REDIS_USERNAME: "app", REDIS_PASSWORD: "pw", REDIS_TLS: true });

    expect(options).toMatchObject({ host: "redis", port: 6379, username: "app", password: "pw", tls: {} });
  });

  it("stays plaintext by default", () => {
    expect(redisOptions(base).tls).toBeUndefined();
  });
});

describe("redisOptions roles (DATA-16)", () => {
  it("lets queue connections wait for Redis, as BullMQ requires", () => {
    expect(redisOptions(base).maxRetriesPerRequest).toBeNull();
  });

  it("fails request-path commands fast", () => {
    const options = redisOptions({ ...base, REDIS_COMMAND_TIMEOUT_MS: 1500 }, "request");

    expect(options.maxRetriesPerRequest).toBe(1);
    expect(options.commandTimeout).toBe(1500);
  });

  it("refuses settings with neither a URL nor a host", () => {
    expect(() => redisOptions({ REDIS_DB: 0 })).toThrow(/REDIS_URL/);
  });

  it("lets explicit credentials override the URL's and keeps REDIS_DB without a URL database", () => {
    const options = redisOptions({
      REDIS_DB: 2,
      REDIS_URL: "redis://user:url-pass@cache:6379",
      REDIS_PASSWORD: "explicit",
    });

    expect(options).toMatchObject({ host: "cache", username: "user", password: "explicit", db: 2 });
    expect(options.tls).toBeUndefined();
  });
});
