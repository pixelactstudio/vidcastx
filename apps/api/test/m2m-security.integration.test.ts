import { env } from "@server/env";
import { tokenRateLimiter } from "@server/modules/internal/rate-limiter";
import { SignJWT } from "jose";
import { beforeEach, describe, expect, it } from "vitest";

import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

const attempt = (index: number) =>
  api.internal.token.post(
    { clientId: "worker-transcoder", clientSecret: "wrong" },
    // Private addresses: a public one is refused before the rate limiter (INTERNAL_PRIVATE_ONLY).
    { headers: { "x-forwarded-for": `10.0.0.${String(index)}` } },
  );

describe("internal endpoints", () => {
  useTestApp();
  beforeEach(async () => {
    await tokenRateLimiter.clear();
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

  it("refuses an internal call forwarded for a public address (TX-05)", async () => {
    const { status } = await api.internal.token.post(
      { clientId: "worker-transcoder", clientSecret: env.TRANSCODER_SECRET },
      { headers: { "x-forwarded-for": "198.51.100.7" } },
    );

    expect(status).toBe(403);
  });
});
