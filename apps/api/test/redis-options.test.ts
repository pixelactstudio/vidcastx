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
