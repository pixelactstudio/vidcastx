import { env } from "@server/env";
import { resolveClientIp } from "@server/modules/internal/client-ip";
import { checkWorkerCredentials, safeEqual } from "@server/modules/internal/credentials";
import { RateLimiter, tokenRateLimiter } from "@server/modules/internal/rate-limiter";
import { signM2MToken, verifyM2MToken } from "@server/modules/internal/token";
import { beforeEach, describe, expect, it } from "bun:test";
import { decodeJwt, SignJWT } from "jose";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { insertVideo } from "./helpers/fixtures";

describe("safeEqual", () => {
  it("compares secrets of any length without throwing", () => {
    expect(safeEqual("secret", "secret")).toBe(true);
    expect(safeEqual("secret", "secreT")).toBe(false);
    expect(safeEqual("secret", "secret-and-more")).toBe(false);
    expect(safeEqual("", "secret")).toBe(false);
  });
});

describe("checkWorkerCredentials", () => {
  const workers = { "worker-a": "alpha-secret" };

  it("accepts the right secret for a known worker", () => {
    expect(checkWorkerCredentials(workers, "worker-a", "alpha-secret")).toBe(true);
  });

  it("rejects a wrong secret, an unknown worker and inherited object keys", () => {
    expect(checkWorkerCredentials(workers, "worker-a", "nope")).toBe(false);
    expect(checkWorkerCredentials(workers, "worker-b", "alpha-secret")).toBe(false);
    expect(checkWorkerCredentials(workers, "constructor", "alpha-secret")).toBe(false);
  });
});

describe("resolveClientIp", () => {
  it("uses the socket address and ignores forwarding headers by default", () => {
    const ip = resolveClientIp({ socketIp: "10.0.0.5", forwardedFor: "1.2.3.4", realIp: "5.6.7.8", trustProxy: false });
    expect(ip).toBe("10.0.0.5");
  });

  it("buckets requests without a socket address together instead of trusting headers", () => {
    expect(resolveClientIp({ socketIp: undefined, forwardedFor: "1.2.3.4", trustProxy: false })).toBe("unknown");
  });

  it("behind a trusted proxy, uses the address that proxy appended (last hop)", () => {
    const ip = resolveClientIp({
      socketIp: "10.0.0.1",
      forwardedFor: "6.6.6.6, 203.0.113.9",
      trustProxy: true,
    });
    expect(ip).toBe("203.0.113.9");
  });

  it("behind a trusted proxy, falls back to X-Real-IP then the socket", () => {
    expect(resolveClientIp({ socketIp: "10.0.0.1", realIp: "203.0.113.7", trustProxy: true })).toBe("203.0.113.7");
    expect(resolveClientIp({ socketIp: "10.0.0.1", trustProxy: true })).toBe("10.0.0.1");
  });
});

describe("RateLimiter", () => {
  it("allows up to the limit per window, then blocks", () => {
    const limiter = new RateLimiter({ limit: 3, windowMs: 1000 });
    const results = [0, 1, 2, 3].map((t) => limiter.isAllowed("ip", t));
    expect(results).toEqual([true, true, true, false]);
  });

  it("tracks addresses independently and recovers after the window", () => {
    const limiter = new RateLimiter({ limit: 1, windowMs: 1000 });
    expect(limiter.isAllowed("a", 0)).toBe(true);
    expect(limiter.isAllowed("b", 0)).toBe(true);
    expect(limiter.isAllowed("a", 500)).toBe(false);
    expect(limiter.isAllowed("a", 1001)).toBe(true);
  });

  it("forgets idle addresses so the map cannot grow without bound", () => {
    const limiter = new RateLimiter({ limit: 5, windowMs: 1000 });
    for (let index = 0; index < 100; index++) limiter.isAllowed(`ip-${String(index)}`, 0);
    expect(limiter.size).toBe(100);

    limiter.isAllowed("fresh", 5000); // a later request sweeps the expired entries

    expect(limiter.size).toBe(1);
  });
});

const secret = new TextEncoder().encode(env.JWT_SECRET);
const make = (iss: string, aud: string, exp: string) =>
  new SignJWT({ role: "internal-worker", machine: "worker-transcoder" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(iss)
    .setAudience(aud)
    .setExpirationTime(exp)
    .sign(secret);

describe("M2M tokens", () => {
  it("round-trips the machine name", async () => {
    const token = await signM2MToken("worker-transcoder");
    expect(await verifyM2MToken(token)).toEqual({ machine: "worker-transcoder" });
  });

  it("rejects a token signed with the right key but without issuer and audience", async () => {
    const bare = await new SignJWT({ role: "internal-worker", machine: "worker-transcoder" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(secret);
    expect(await verifyM2MToken(bare)).toBeNull();
  });

  it("rejects the wrong audience, the wrong issuer and an expired token", async () => {
    const good = await signM2MToken("worker-transcoder");
    const payload = decodeJwt(good);

    expect(await verifyM2MToken(await make(payload.iss ?? "", "playback", "1h"))).toBeNull();
    expect(await verifyM2MToken(await make("someone-else", String(payload.aud), "1h"))).toBeNull();
    expect(await verifyM2MToken(await make(payload.iss ?? "", String(payload.aud), "-1h"))).toBeNull();
  });

  it("rejects garbage and tokens without the worker role", async () => {
    expect(await verifyM2MToken("not-a-jwt")).toBeNull();
    const good = await signM2MToken("worker-transcoder");
    const payload = decodeJwt(good);
    const noRole = await new SignJWT({ machine: "worker-transcoder" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(payload.iss ?? "")
      .setAudience(String(payload.aud))
      .setExpirationTime("1h")
      .sign(secret);
    expect(await verifyM2MToken(noRole)).toBeNull();
  });
});

const attempt = (index: number) =>
  api.internal.token.post(
    { clientId: "worker-transcoder", clientSecret: "wrong" },
    { headers: { "x-forwarded-for": `198.51.100.${String(index)}` } },
  );

describe("internal endpoints", () => {
  useTestApp();
  beforeEach(() => {
    tokenRateLimiter.clear();
  });

  it("refuses a status update authenticated by a correctly signed token lacking iss/aud", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    const bare = await new SignJWT({ role: "internal-worker", machine: "worker-transcoder" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(env.JWT_SECRET));

    const { status } = await api.internal
      .videos({ id: video.id })
      .status.patch({ status: "ready" }, { headers: { authorization: `Bearer ${bare}` } });

    expect(status).toBe(403);
  });

  it("cannot dodge the token rate limit by rotating X-Forwarded-For", async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 12; index++) statuses.push((await attempt(index)).status);

    expect(statuses.slice(0, 10).every((code) => code === 401)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });
});
