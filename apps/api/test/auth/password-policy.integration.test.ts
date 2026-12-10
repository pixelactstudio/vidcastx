import type { Mailer } from "@vidcastx/auth/email";
import { auth as apiAuth } from "@server/auth/server";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { initAuth } from "@vidcastx/auth";
import { resetDatabase } from "@vidcastx/testing/fixtures";


const silentMailer: Mailer = { mode: "log", send: () => Promise.resolve() };

function buildAuth(passwordBreachCheck: boolean) {
  return initAuth({
    baseURL: "http://localhost:4001",
    secret: "test-better-auth-secret-at-least-32-characters",
    trustedOrigins: ["http://localhost:4000"],
    passwordBreachCheck,
    email: { mailer: silentMailer, appUrl: "http://localhost:4000", verificationRequired: false },
  });
}

const BREACHED = "password123-breached";

/** Answers Have I Been Pwned's range API as if `BREACHED` were in it, and counts the calls. */
function fakePwnedPasswords() {
  const hash = createHash("sha1").update(BREACHED).digest("hex").toUpperCase();
  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith("https://api.pwnedpasswords.com/range/")) return realFetch(input, init);
    calls.push(url);
    const body = url.endsWith(hash.slice(0, 5)) ? `${hash.slice(5)}:42\r\n` : "";
    return new Response(body, { status: 200, headers: { "content-type": "text/plain" } });
  });
  return calls;
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("password policy", () => {
  it("accepts a 128-character passphrase and refuses a longer one", async () => {
    const auth = buildAuth(false);
    const passphrase = "correct horse battery staple ".repeat(5).slice(0, 128);

    await expect(
      auth.api.signUpEmail({ body: { name: "Ada", email: "ada@example.com", password: passphrase } }),
    ).resolves.toMatchObject({ user: { email: "ada@example.com" } });
    await expect(
      auth.api.signUpEmail({ body: { name: "Bob", email: "bob@example.com", password: `${passphrase}x` } }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("refuses a breached password when the check is on", async () => {
    const calls = fakePwnedPasswords();
    const auth = buildAuth(true);

    await expect(
      auth.api.signUpEmail({ body: { name: "Ada", email: "ada@example.com", password: BREACHED } }),
    ).rejects.toMatchObject({ statusCode: 400, body: { code: "PASSWORD_COMPROMISED" } });
    await expect(
      auth.api.signUpEmail({ body: { name: "Bob", email: "bob@example.com", password: "a-fresh-passphrase-42" } }),
    ).resolves.toMatchObject({ user: { email: "bob@example.com" } });
    expect(calls).toHaveLength(2);
  });

  it("asks nobody when the check is off, as in the API by default", async () => {
    const calls = fakePwnedPasswords();

    await expect(
      buildAuth(false).api.signUpEmail({ body: { name: "Ada", email: "ada@example.com", password: BREACHED } }),
    ).resolves.toMatchObject({ user: { email: "ada@example.com" } });
    await expect(
      apiAuth.api.signUpEmail({ body: { name: "Bob", email: "bob@example.com", password: BREACHED } }),
    ).resolves.toMatchObject({ user: { email: "bob@example.com" } });
    expect(calls).toEqual([]);
  });
});
