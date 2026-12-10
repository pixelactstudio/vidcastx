import type { MailMessage, Mailer } from "@vidcastx/auth/email";
import { beforeEach, describe, expect, it } from "vitest";

import { initAuth } from "@vidcastx/auth";
import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";
import { resetDatabase } from "@vidcastx/testing/fixtures";

const APP_URL = "http://localhost:4000";
const PASSWORD = "correct-horse-battery";

function buildAuth(verificationRequired: boolean) {
  const sent: MailMessage[] = [];
  const mailer: Mailer = {
    mode: "smtp",
    send: (message) => {
      sent.push(message);
      return Promise.resolve();
    },
  };
  const auth = initAuth({
    baseURL: "http://localhost:4001",
    secret: "test-better-auth-secret-at-least-32-characters",
    trustedOrigins: [APP_URL],
    email: { mailer, appUrl: APP_URL, verificationRequired },
  });
  return { auth, sent };
}

type TestAuth = ReturnType<typeof buildAuth>["auth"];

async function signedIn(auth: TestAuth, email: string, verified: boolean) {
  const context = await auth.$context;
  const { user: created } = await auth.api.signUpEmail({ body: { name: email, email, password: PASSWORD } });
  if (verified) await context.internalAdapter.updateUser(created.id, { emailVerified: true });
  const { headers } = await auth.api.signInEmail({ body: { email, password: PASSWORD }, returnHeaders: true });
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { userId: created.id, headers: new Headers({ cookie }) };
}

async function emailOf(userId: string): Promise<string | undefined> {
  const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  return row?.email;
}

beforeEach(async () => {
  await resetDatabase();
});

describe("changing the email address", () => {
  it("sends a verified account a link at the new address and keeps the old one meanwhile", async () => {
    const { auth, sent } = buildAuth(true);
    const ada = await signedIn(auth, "ada@example.com", true);
    sent.length = 0;

    await auth.api.changeEmail({ body: { newEmail: "ada@newco.example" }, headers: ada.headers });

    expect(await emailOf(ada.userId)).toBe("ada@example.com");
    expect(sent.map((message) => message.to)).toEqual(["ada@newco.example"]);
  });

  it("changes an unverified account at once on a server that does not verify", async () => {
    const { auth } = buildAuth(false);
    const bob = await signedIn(auth, "bob@example.com", false);

    await auth.api.changeEmail({ body: { newEmail: "bob@newco.example" }, headers: bob.headers });

    expect(await emailOf(bob.userId)).toBe("bob@newco.example");
  });

  it("never moves an account onto an address another account has", async () => {
    const { auth, sent } = buildAuth(false);
    await signedIn(auth, "taken@example.com", false);
    const eve = await signedIn(auth, "eve@example.com", false);
    sent.length = 0;

    await auth.api.changeEmail({ body: { newEmail: "taken@example.com" }, headers: eve.headers });

    expect(await emailOf(eve.userId)).toBe("eve@example.com");
    expect(sent).toEqual([]);
  });
});
