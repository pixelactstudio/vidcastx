import type { Mailer, MailMessage } from "@vidcastx/auth/email";
import { beforeEach, describe, expect, it } from "vitest";

import { initAuth } from "@vidcastx/auth";
import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { invitation } from "@vidcastx/database/schema/auth-schema";
import { resetDatabase } from "@vidcastx/testing/fixtures";

const APP_URL = "http://localhost:4000";

/** A mailer that records what Better-Auth asks it to send. */
function recordingMailer(): Mailer & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return {
    mode: "log",
    sent,
    send: (message) => {
      sent.push(message);
      return Promise.resolve();
    },
  };
}

function buildAuth(mailer: Mailer, verificationRequired: boolean) {
  return initAuth({
    baseURL: "http://localhost:4001",
    secret: "test-better-auth-secret-at-least-32-characters",
    trustedOrigins: [APP_URL],
    githubClientId: "x",
    githubClientSecret: "x",
    discordClientId: "x",
    discordClientSecret: "x",
    email: { mailer, appUrl: APP_URL, verificationRequired },
  });
}

/** The first http(s) link in a plain-text email body. */
function linkIn(message: MailMessage | undefined): string {
  const link = /https?:\/\/\S+/.exec(message?.text ?? "")?.[0];
  if (!link) throw new Error("no link in the email");
  return link;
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

describe("with email verification required", () => {
  it("emails a verification link on sign-up that is valid for 24 hours", async () => {
    const mailer = recordingMailer();
    const auth = buildAuth(mailer, true);

    const { token } = await auth.api.signUpEmail({
      body: { name: "Ada", email: "ada@example.com", password: "correct-horse-battery" },
    });

    expect(token).toBeNull();
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]).toMatchObject({ to: "ada@example.com", subject: "Verify your email for VidcastX" });
    expect(linkIn(mailer.sent[0])).toContain("/api/auth/verify-email?token=");
    expect(mailer.sent[0]?.text).toContain("expires in 24 hours");
  });

  it("refuses to sign in before the email is verified", async () => {
    const mailer = recordingMailer();
    const auth = buildAuth(mailer, true);
    await auth.api.signUpEmail({ body: { name: "Ada", email: "ada@example.com", password: "correct-horse-battery" } });

    const error = await failureOf(
      auth.api.signInEmail({ body: { email: "ada@example.com", password: "correct-horse-battery" } }),
    );
    expect(error).toMatchObject({ body: { code: "EMAIL_NOT_VERIFIED" } });
    // Signing in again re-sends the link.
    expect(mailer.sent).toHaveLength(2);
  });
});

describe("without email verification", () => {
  it("signs the user in on sign-up and sends nothing", async () => {
    const mailer = recordingMailer();
    const auth = buildAuth(mailer, false);

    const { token } = await auth.api.signUpEmail({
      body: { name: "Ada", email: "ada@example.com", password: "correct-horse-battery" },
    });

    expect(token).toBeTruthy();
    expect(mailer.sent).toEqual([]);
  });
});

describe("password reset", () => {
  it("emails a reset link, and the link's token resets the password", async () => {
    const mailer = recordingMailer();
    const auth = buildAuth(mailer, false);
    await auth.api.signUpEmail({ body: { name: "Ada", email: "ada@example.com", password: "correct-horse-battery" } });

    await auth.api.requestPasswordReset({
      body: { email: "ada@example.com", redirectTo: `${APP_URL}/reset-password` },
    });

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]).toMatchObject({ to: "ada@example.com", subject: "Reset your VidcastX password" });
    expect(mailer.sent[0]?.text).toContain("expires in 1 hour");

    const token = new URL(linkIn(mailer.sent[0])).pathname.split("/").at(-1);
    if (!token) throw new Error("no token in the reset link");
    await auth.api.resetPassword({ body: { newPassword: "a-brand-new-password", token } });

    const signedIn = await auth.api.signInEmail({
      body: { email: "ada@example.com", password: "a-brand-new-password" },
    });
    expect(signedIn.token).toBeTruthy();
  });

  it("sends nothing for an address that has no account", async () => {
    const mailer = recordingMailer();
    const auth = buildAuth(mailer, false);
    await auth.api.requestPasswordReset({
      body: { email: "nobody@example.com", redirectTo: `${APP_URL}/reset-password` },
    });
    expect(mailer.sent).toEqual([]);
  });
});

describe("organization invitations", () => {
  it("emails a link to the app's accept page", async () => {
    const mailer = recordingMailer();
    const auth = buildAuth(mailer, false);
    const signUp = await auth.api.signUpEmail({
      body: { name: "Grace", email: "grace@example.com", password: "correct-horse-battery" },
      returnHeaders: true,
    });
    const cookie = signUp.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const headers = new Headers({ cookie });

    const org = await auth.api.createOrganization({ body: { name: "Acme", slug: "acme" }, headers });
    const created = await auth.api.createInvitation({
      body: { email: "ada@example.com", role: "member", organizationId: org.id },
      headers,
    });

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]).toMatchObject({
      to: "ada@example.com",
      subject: "Grace invited you to Acme on VidcastX",
    });
    expect(linkIn(mailer.sent[0])).toBe(`${APP_URL}/accept-invitation/${created.id}`);
    expect(mailer.sent[0]?.text).toContain("expires in 48 hours");

    const [row] = await db.select().from(invitation).where(eq(invitation.id, created.id));
    expect(row?.status).toBe("pending");
  });
});
