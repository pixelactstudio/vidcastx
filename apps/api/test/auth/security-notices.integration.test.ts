import type { MailMessage, MailSender } from "@vidcastx/auth/email";
import { beforeEach, describe, expect, it } from "vitest";

import { initAuth } from "@vidcastx/auth";
import { resetDatabase } from "@vidcastx/testing/fixtures";

const APP_URL = "http://localhost:4000";
const PASSWORD = "correct-horse-battery";

function buildAuth(verificationRequired: boolean) {
  const sent: MailMessage[] = [];
  const mailer: MailSender = {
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

function linkToken(message: MailMessage | undefined, pattern: RegExp): string {
  const token = message?.text.match(pattern)?.[1];
  if (token === undefined) throw new Error(`No link matching ${String(pattern)} in ${message?.text ?? "no message"}`);
  return token;
}

const subjects = (sent: MailMessage[]) => sent.map((message) => [message.to, message.subject]);

beforeEach(async () => {
  await resetDatabase();
});

describe("security notices (DATA-27)", () => {
  it("tells the user their password was changed, and whether other sessions were signed out", async () => {
    const { auth, sent } = buildAuth(false);
    const ada = await signedIn(auth, "ada@example.com", false);
    sent.length = 0;

    await auth.api.changePassword({
      body: { currentPassword: PASSWORD, newPassword: "another-horse-battery" },
      headers: ada.headers,
    });

    expect(subjects(sent)).toEqual([["ada@example.com", "Your Vidcastx password was changed"]]);
    expect(sent[0]?.text).not.toContain("signed out");

    sent.length = 0;
    await auth.api.changePassword({
      body: { currentPassword: "another-horse-battery", newPassword: PASSWORD, revokeOtherSessions: true },
      headers: ada.headers,
    });
    expect(sent[0]?.text).toContain("other sessions were signed out");
  });

  it("tells the user their password was reset", async () => {
    const { auth, sent } = buildAuth(false);
    await signedIn(auth, "ada@example.com", false);
    sent.length = 0;

    await auth.api.requestPasswordReset({ body: { email: "ada@example.com", redirectTo: `${APP_URL}/reset` } });
    const token = linkToken(sent[0], /reset-password\/([\w-]+)/);
    sent.length = 0;
    await auth.api.resetPassword({ body: { token, newPassword: "another-horse-battery" } });

    expect(subjects(sent)).toEqual([["ada@example.com", "Your Vidcastx password was changed"]]);
  });

  it("tells the old address when the address changes at once", async () => {
    const { auth, sent } = buildAuth(false);
    const bob = await signedIn(auth, "bob@example.com", false);
    sent.length = 0;

    await auth.api.changeEmail({ body: { newEmail: "bob@newco.example" }, headers: bob.headers });

    // The new address also gets its verification link.
    const notice = sent.find((message) => message.to === "bob@example.com");
    expect(notice?.subject).toBe("The email address of your Vidcastx account was changed");
    expect(notice?.text).toContain("bob@newco.example");
    expect(sent.map((message) => message.to).toSorted()).toEqual(["bob@example.com", "bob@newco.example"]);
  });

  it("tells the old address once the new one is verified, not before", async () => {
    const { auth, sent } = buildAuth(true);
    const ada = await signedIn(auth, "ada@example.com", true);
    sent.length = 0;

    await auth.api.changeEmail({ body: { newEmail: "ada@newco.example" }, headers: ada.headers });
    expect(sent.map((message) => message.to)).toEqual(["ada@newco.example"]);
    const token = linkToken(sent[0], /verify-email\?token=([\w.-]+)/);
    sent.length = 0;
    await auth.api.verifyEmail({ query: { token } });

    expect(sent.map((message) => message.to)).toEqual(["ada@example.com"]);
    expect(sent[0]?.text).toContain("ada@newco.example");
  });

  it("tells the user their account is scheduled for deletion", async () => {
    const { auth, sent } = buildAuth(false);
    const ada = await signedIn(auth, "ada@example.com", false);
    sent.length = 0;

    // Better-Auth answers a scheduled deletion with an "OK" APIError.
    await auth.api.deleteUser({ body: { password: PASSWORD }, headers: ada.headers }).catch((error: unknown) => error);

    expect(subjects(sent)).toEqual([["ada@example.com", "Your Vidcastx account will be deleted"]]);
  });

  it("tells a member their role changed", async () => {
    const { auth, sent } = buildAuth(false);
    const owner = await signedIn(auth, "owner@example.com", false);
    const grace = await signedIn(auth, "grace@example.com", false);
    const org = await auth.api.createOrganization({ body: { name: "Acme", slug: "acme" }, headers: owner.headers });
    const added = await auth.api.addMember({ body: { userId: grace.userId, role: "member", organizationId: org.id } });
    sent.length = 0;

    await auth.api.updateMemberRole({
      body: { memberId: added.id, role: "admin", organizationId: org.id },
      headers: owner.headers,
    });

    expect(sent.map((message) => message.to)).toEqual(["grace@example.com"]);
    expect(sent[0]?.text).toContain("Acme");
  });
});
