import type { Mailer } from "@vidcastx/auth/email";
import { AUTH_CLIENT_IP_HEADER, stampAuthClientIp } from "@server/auth/client-ip";
import { auth as apiAuth } from "@server/auth/server";
import { describe, expect, it } from "vitest";

import { initAuth } from "@vidcastx/auth";

const silentMailer: Mailer = { mode: "log", send: () => Promise.resolve() };

const auth = initAuth({
  baseURL: "http://localhost:4001",
  secret: "test-better-auth-secret-at-least-32-characters",
  trustedOrigins: ["http://localhost:4000"],
  clientIpHeader: AUTH_CLIENT_IP_HEADER,
  rateLimitEnabled: true,
  email: { mailer: silentMailer, appUrl: "http://localhost:4000", verificationRequired: false },
});

/** A failed sign-in as it reaches the API: from `socketIp`, claiming `forwardedFor`. */
async function signInAttempt(socketIp: string, forwardedFor: string): Promise<number> {
  const request = new Request("http://localhost:4001/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:4000", "x-forwarded-for": forwardedFor },
    body: JSON.stringify({ email: "victim@example.com", password: "wrong-password-guess" }),
  });
  stampAuthClientIp({ request, server: { requestIP: () => ({ address: socketIp }) } }, false);
  const response = await auth.handler(request);
  return response.status;
}

describe("sign-in rate limit", () => {
  it("is not reset by a new X-Forwarded-For on every attempt", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      statuses.push(await signInAttempt("198.51.100.1", `203.0.113.${String(attempt + 1)}`));
    }
    expect(statuses.at(-1)).toBe(429);
  });

  it("counts each client address on its own", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      statuses.push(await signInAttempt(`198.51.100.${String(attempt + 10)}`, "203.0.113.1"));
    }
    expect(statuses).not.toContain(429);
  });

  it("is keyed on the API's own header in the API's auth instance", async () => {
    const { options } = await apiAuth.$context;
    expect(options.advanced).toMatchObject({ ipAddress: { ipAddressHeaders: [AUTH_CLIENT_IP_HEADER] } });
  });
});
