import type { Mailer } from "@vidcastx/auth/email";
import { beforeEach, describe, expect, it } from "vitest";

import { initAuth } from "@vidcastx/auth";
import { resetDatabase } from "@vidcastx/testing/fixtures";

const PASSWORD = "correct-horse-battery";
const silentMailer: Mailer = { mode: "log", send: () => Promise.resolve() };

function buildAuth(signUpMode: "open" | "invite-only") {
  return initAuth({
    baseURL: "http://localhost:4001",
    secret: "test-better-auth-secret-at-least-32-characters",
    trustedOrigins: ["http://localhost:4000"],
    signUpMode,
    email: { mailer: silentMailer, appUrl: "http://localhost:4000", verificationRequired: false },
  });
}

type TestAuth = ReturnType<typeof buildAuth>;

async function signUp(auth: TestAuth, email: string): Promise<Headers> {
  const { headers } = await auth.api.signUpEmail({
    body: { name: email, email, password: PASSWORD },
    returnHeaders: true,
  });
  return new Headers({
    cookie: headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });
}

async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to fail");
}

beforeEach(async () => {
  await resetDatabase();
});

describe("invite-only sign-up", () => {
  it("lets the first account in and lets it create the first organization", async () => {
    const auth = buildAuth("invite-only");
    const headers = await signUp(auth, "operator@example.com");

    const org = await auth.api.createOrganization({ body: { name: "Acme", slug: "acme" }, headers });

    expect(org.name).toBe("Acme");
  });

  it("refuses anyone else without an invitation", async () => {
    const auth = buildAuth("invite-only");
    await signUp(auth, "operator@example.com");

    const error = await failureOf(signUp(auth, "stranger@example.com"));

    expect(error).toMatchObject({ statusCode: 403, body: { code: "SIGN_UP_INVITE_ONLY" } });
  });

  it("admits an invited address, which then cannot open its own organization", async () => {
    const auth = buildAuth("invite-only");
    const operator = await signUp(auth, "operator@example.com");
    const org = await auth.api.createOrganization({ body: { name: "Acme", slug: "acme" }, headers: operator });
    await auth.api.createInvitation({
      body: { email: "Teammate@Example.com", role: "member", organizationId: org.id },
      headers: operator,
    });

    const teammate = await signUp(auth, "teammate@example.com");
    const error = await failureOf(
      auth.api.createOrganization({ body: { name: "Side", slug: "side" }, headers: teammate }),
    );

    expect(error).toMatchObject({ statusCode: 403 });
    // The operator, an owner, still can.
    const second = await auth.api.createOrganization({ body: { name: "Second", slug: "second" }, headers: operator });
    expect(second.name).toBe("Second");
  });
});

describe("open sign-up", () => {
  it("lets anyone sign up and create an organization", async () => {
    const auth = buildAuth("open");
    await signUp(auth, "operator@example.com");
    const headers = await signUp(auth, "stranger@example.com");

    const org = await auth.api.createOrganization({ body: { name: "Mine", slug: "mine" }, headers });

    expect(org.name).toBe("Mine");
  });
});
