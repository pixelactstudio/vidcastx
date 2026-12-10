import { apiRateLimitSettings, consumeOrgRequest } from "@server/auth/rate-limit";
import { afterEach, describe, expect, it } from "vitest";

import { app } from "@server/app";

import { useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

const defaultLimit = apiRateLimitSettings.perMinute;

afterEach(() => {
  apiRateLimitSettings.perMinute = defaultLimit;
});

function listVideos(headers: Record<string, string>): Promise<Response> {
  return app.handle(new Request("http://localhost:4001/api/v1/videos", { headers }));
}

// API-20: one organization's runaway integration cannot take the whole API's capacity.
describe("per-organization rate limit on /v1", () => {
  it("answers 429 with Retry-After once an organization is over its minute, without touching other organizations", async () => {
    apiRateLimitSettings.perMinute = 3;
    const busy = await createSession();
    const quiet = await createSession();

    const first = await listVideos(busy.headers);
    expect(first.status).toBe(200);
    expect(first.headers.get("ratelimit-limit")).toBe("3");
    expect(first.headers.get("ratelimit-remaining")).toBe("2");
    await listVideos(busy.headers);
    expect((await listVideos(busy.headers)).headers.get("ratelimit-remaining")).toBe("0");

    const refused = await listVideos(busy.headers);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: "Too many requests for this organization. Try again later." });
    const retryAfter = Number(refused.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);

    expect((await listVideos(quiet.headers)).status).toBe(200);
  });

  it("counts a request once, however many guards it passes", async () => {
    apiRateLimitSettings.perMinute = 5;
    const session = await createSession();

    // Item routes resolve the principal in a nested guard too.
    const response = await app.handle(
      new Request("http://localhost:4001/api/v1/videos/vid_missing", { headers: session.headers }),
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("ratelimit-remaining")).toBe("4");
  });

  it("turns off at 0", async () => {
    apiRateLimitSettings.perMinute = 0;
    const session = await createSession();

    const response = await listVideos(session.headers);

    expect(response.status).toBe(200);
    expect(response.headers.get("ratelimit-limit")).toBeNull();
    expect(await consumeOrgRequest(session.orgId)).toBeNull();
  });

  it("resets with the minute", async () => {
    apiRateLimitSettings.perMinute = 1;
    const session = await createSession();
    const minute = 60_000 * 29_000_000;

    expect((await consumeOrgRequest(session.orgId, minute + 1000))?.allowed).toBe(true);
    const over = await consumeOrgRequest(session.orgId, minute + 59_500);
    expect(over).toEqual({ allowed: false, limit: 1, remaining: 0, resetSeconds: 1 });
    expect((await consumeOrgRequest(session.orgId, minute + 60_000))?.allowed).toBe(true);
  });
});
