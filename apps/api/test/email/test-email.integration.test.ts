import type { Mailer, MailMessage } from "@vidcastx/auth/email";
import type { MockInstance } from "vitest";
import { mailer as activeMailer, setMailer } from "@server/email/mailer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EmailProviderError } from "@vidcastx/auth/email";
import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

useTestApp();

function fakeMailer(mode: Mailer["mode"], outcome: string | Error = "msg_1"): Mailer & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return {
    mode,
    sent,
    send: (message) => {
      sent.push(message);
      if (outcome instanceof Error) return Promise.reject(outcome);
      return Promise.resolve({ messageId: mode === "log" ? null : outcome });
    },
    verify: () => Promise.resolve("skipped"),
  };
}

async function emailOf(userId: string): Promise<string> {
  const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  if (!row) throw new Error("no such user");
  return row.email;
}

const original = activeMailer();
let error: MockInstance<Console["error"]>;
beforeEach(() => {
  error = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  setMailer(original);
  error.mockRestore();
});

describe("POST /v1/system/test-email (CFGP-05)", () => {
  it("sends a test email to the owner's own address and returns the provider's message ID", async () => {
    const provider = fakeMailer("postmark", "pm-42");
    setMailer(provider);
    const owner = await createSession({ role: "owner" });
    const address = await emailOf(owner.userId);

    const { data, status } = await api.v1.system["test-email"].post(undefined, { headers: owner.headers });

    expect(status).toBe(200);
    expect(data).toEqual({ provider: "postmark", delivered: true, messageId: "pm-42", to: address });
    expect(provider.sent).toHaveLength(1);
    expect(provider.sent[0]).toMatchObject({ to: address, subject: "Test email from Vidcastx" });
    expect(provider.sent[0]?.text).toContain("sent through postmark");
  });

  it("answers 502 with the provider's error text when it refuses", async () => {
    setMailer(fakeMailer("resend", new EmailProviderError("resend", 403, "The videos.test domain is not verified")));
    const owner = await createSession({ role: "owner" });

    const { error: failure, status } = await api.v1.system["test-email"].post(undefined, { headers: owner.headers });

    expect(status).toBe(502);
    expect(JSON.stringify(failure?.value)).toContain("The videos.test domain is not verified");
  });

  it("says nothing was delivered in log mode", async () => {
    setMailer(fakeMailer("log"));
    const owner = await createSession({ role: "owner" });

    const { data, status } = await api.v1.system["test-email"].post(undefined, { headers: owner.headers });

    expect(status).toBe(200);
    expect(data).toMatchObject({ provider: "log", delivered: false, messageId: null });
  });

  it("is for owners only: admins, members and API keys are refused", async () => {
    const provider = fakeMailer("smtp");
    setMailer(provider);
    const owner = await createSession({ role: "owner" });
    const admin = await createSession({ role: "admin", orgId: owner.orgId });
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const key = await api.v1["api-keys"].post({ name: "ci" }, { headers: owner.headers });
    const secret = key.data?.secret;
    if (!secret) throw new Error("could not create an API key");

    for (const headers of [admin.headers, member.headers, { authorization: `Bearer ${secret}` }]) {
      const { status } = await api.v1.system["test-email"].post(undefined, { headers });
      expect(status).toBe(403);
    }
    expect((await api.v1.system["test-email"].post()).status).toBe(401);
    expect(provider.sent).toEqual([]);
  });
});
