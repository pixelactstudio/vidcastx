import type { MockInstance } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MailMessage } from "../../src/email";
import type { FakeSmtpServer } from "../helpers/fake-smtp-server";
import { createAuthEmails, createMailer, verificationEmail } from "../../src/email";
import { startFakeSmtpServer } from "../helpers/fake-smtp-server";

const FROM = "VidcastX <no-reply@example.com>";
const MESSAGE: MailMessage = {
  to: "ada@example.com",
  subject: "Verify your email",
  text: "Open https://example.com/verify?token=abc123&next=%2Fhome now",
  html: '<p>Open <a href="https://example.com/verify?token=abc123">this link</a></p>',
};

let smtp: FakeSmtpServer | null = null;

afterEach(async () => {
  await smtp?.close();
  smtp = null;
});

async function mailerFor(
  server: FakeSmtpServer,
  auth: { user: string; pass: string } | null = null,
  from: string = FROM,
) {
  return createMailer({
    smtp: { host: server.host, port: server.port, secure: false, auth },
    from,
    logMessageBodies: false,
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

describe("delivering through SMTP", () => {
  it("hands the server a message with the right sender, recipient, subject and both bodies", async () => {
    smtp = await startFakeSmtpServer();
    const mailer = await mailerFor(smtp);

    await mailer.send(MESSAGE);

    expect(smtp.messages).toHaveLength(1);
    const [received] = smtp.messages;
    expect(received).toMatchObject({ from: "no-reply@example.com", recipients: ["ada@example.com"] });
    expect(received?.headers).toMatchObject({
      from: FROM,
      to: "ada@example.com",
      subject: "Verify your email",
    });
    expect(received?.parts.map((part) => [part.contentType.split(";")[0], part.body.trim()])).toEqual([
      ["text/plain", MESSAGE.text],
      ["text/html", MESSAGE.html],
    ]);
  });

  it("keeps non-ASCII text intact", async () => {
    smtp = await startFakeSmtpServer();
    const mailer = await mailerFor(smtp);
    const content = verificationEmail({
      appName: "VidcastX",
      userName: "Zoë Müller",
      url: "https://example.com/v?t=1",
      expiresInSeconds: 86_400,
    });

    await mailer.send({ to: "zoe@example.com", ...content });

    const text = smtp.messages[0]?.parts.find((part) => part.contentType.startsWith("text/plain"));
    expect(text?.body).toContain("Hi Zoë Müller,");
    expect(text?.body).toContain("https://example.com/v?t=1");
  });

  it("logs in when the server needs a login", async () => {
    smtp = await startFakeSmtpServer({ credentials: { user: "mailer", pass: "p@ss word" } });
    const mailer = await mailerFor(smtp, { user: "mailer", pass: "p@ss word" });

    await mailer.send(MESSAGE);

    expect(smtp.messages[0]?.authenticatedAs).toEqual({ user: "mailer", pass: "p@ss word" });
  });

  it("rejects when the login is wrong, and delivers nothing", async () => {
    smtp = await startFakeSmtpServer({ credentials: { user: "mailer", pass: "right" } });
    const mailer = await mailerFor(smtp, { user: "mailer", pass: "wrong" });

    const failure = await failureOf(mailer.send(MESSAGE));

    expect(failure).toMatchObject({ responseCode: 535 });
    expect(smtp.messages).toEqual([]);
  });

  it("rejects when the server needs a login and none was configured", async () => {
    smtp = await startFakeSmtpServer({ credentials: { user: "mailer", pass: "right" } });
    const mailer = await mailerFor(smtp);

    expect(await failureOf(mailer.send(MESSAGE))).toMatchObject({ responseCode: 530 });
  });

  it("rejects when the server refuses the recipient", async () => {
    smtp = await startFakeSmtpServer({ refuseRecipients: ["ada@example.com"] });
    const mailer = await mailerFor(smtp);

    expect(await failureOf(mailer.send(MESSAGE))).toMatchObject({ responseCode: 550 });
    expect(smtp.messages).toEqual([]);
  });

  it("rejects when nothing is listening", async () => {
    const closed = await startFakeSmtpServer();
    const { host, port } = closed;
    await closed.close();
    const mailer = createMailer({
      smtp: { host, port, secure: false, auth: null },
      from: FROM,
      logMessageBodies: false,
    });

    expect(await failureOf(mailer.send(MESSAGE))).toBeInstanceOf(Error);
  });
});

describe("the emails Better-Auth asks for", () => {
  let error: MockInstance<Console["error"]>;
  beforeEach(() => {
    error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    error.mockRestore();
  });

  it("arrive through SMTP: a verification link, a reset link and an invitation", async () => {
    smtp = await startFakeSmtpServer();
    const emails = createAuthEmails({
      mailer: await mailerFor(smtp),
      appName: "VidcastX",
      appUrl: "https://app.example.com",
    });

    await emails.sendVerificationEmail({
      user: { email: "ada@example.com", name: "Ada" },
      url: "https://api.example.com/verify?t=1",
    });
    await emails.sendResetPassword({ user: { email: "ada@example.com" }, url: "https://app.example.com/reset/xyz" });
    await emails.sendInvitationEmail({
      id: "inv 1/2",
      email: "grace@example.com",
      role: "member",
      organization: { name: "Acme" },
      inviter: { user: { name: "Ada" } },
    });

    await expect.poll(() => smtp?.messages.length).toBe(3);
    const bySubject = Object.fromEntries(
      (smtp?.messages ?? []).map((message) => [message.headers.subject, message] as const),
    );
    expect(bySubject["Verify your email for VidcastX"]?.parts[0]?.body).toContain("https://api.example.com/verify?t=1");
    expect(bySubject["Reset your VidcastX password"]?.parts[0]?.body).toContain("https://app.example.com/reset/xyz");
    const invitation = bySubject["Ada invited you to Acme on VidcastX"];
    expect(invitation?.recipients).toEqual(["grace@example.com"]);
    expect(invitation?.parts[0]?.body).toContain("https://app.example.com/accept-invitation/inv%201%2F2");
  });

  it("never fail the request when the mail server is down; the failure is only logged", async () => {
    const closed = await startFakeSmtpServer();
    const { host, port } = closed;
    await closed.close();
    const emails = createAuthEmails({
      mailer: createMailer({ smtp: { host, port, secure: false, auth: null }, from: FROM, logMessageBodies: false }),
      appName: "VidcastX",
      appUrl: "https://app.example.com",
    });

    await expect(
      emails.sendVerificationEmail({ user: { email: "ada@example.com" }, url: "https://api.example.com/verify?t=1" }),
    ).resolves.toBeUndefined();

    await expect.poll(() => error.mock.calls.length).toBe(1);
    expect(error.mock.calls[0]?.[0]).toBe('[email] failed to send "Verify your email for VidcastX"');
  });
});
