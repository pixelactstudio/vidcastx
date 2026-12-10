import type { Mailer } from "@vidcastx/auth/email";
import type { FetchServer } from "@vidcastx/testing/http-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { initAuth } from "@vidcastx/auth";
import { resetDatabase } from "@vidcastx/testing/fixtures";
import { startFetchServer } from "@vidcastx/testing/http-server";

const silentMailer: Mailer = { mode: "log", send: () => Promise.resolve() };
const GOOD_ANSWER = "solved-by-a-person";

let verifier: FetchServer;

beforeAll(async () => {
  // Stands in for Turnstile's siteverify: only GOOD_ANSWER passes.
  verifier = await startFetchServer(async (request) => {
    const body: unknown = await request.json();
    const answer = typeof body === "object" && body !== null && "response" in body ? body.response : undefined;
    return Response.json({ success: answer === GOOD_ANSWER, "error-codes": [] });
  });
});

afterAll(async () => {
  await verifier.close();
});

beforeEach(async () => {
  await resetDatabase();
});

function buildAuth() {
  return initAuth({
    baseURL: "http://localhost:4001",
    secret: "test-better-auth-secret-at-least-32-characters",
    trustedOrigins: ["http://localhost:4000"],
    captcha: { provider: "turnstile", secretKey: "test-secret", siteVerifyURLOverride: `${verifier.url}/siteverify` },
    email: { mailer: silentMailer, appUrl: "http://localhost:4000", verificationRequired: false },
  });
}

async function signUp(auth: ReturnType<typeof buildAuth>, answer: string | null): Promise<number> {
  const headers: Record<string, string> = { "content-type": "application/json", origin: "http://localhost:4000" };
  if (answer !== null) headers["x-captcha-response"] = answer;
  const response = await auth.handler(
    new Request("http://localhost:4001/api/auth/sign-up/email", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Ada", email: "ada@example.com", password: "correct-horse-battery" }),
    }),
  );
  return response.status;
}

describe("captcha on sign-up", () => {
  it("refuses a request without an answer", async () => {
    expect(await signUp(buildAuth(), null)).toBe(400);
  });

  it("refuses a wrong answer", async () => {
    expect(await signUp(buildAuth(), "a-bot-guess")).toBe(403);
  });

  it("lets a solved captcha through", async () => {
    expect(await signUp(buildAuth(), GOOD_ANSWER)).toBe(200);
  });
});
