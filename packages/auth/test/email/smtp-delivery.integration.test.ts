import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { Mailer, MailMessage, MailSender } from "../../src/email";
import type { FakeSmtpServer } from "../helpers/fake-smtp-server";
import { createAuthEmails, createMailer, DEFAULT_BRANDING, parseMailbox, verificationEmail } from "../../src/email";
import { startFakeSmtpServer } from "../helpers/fake-smtp-server";

const FROM = "Vidcastx <no-reply@example.com>";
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

function smtpTo(host: string, port: number, auth: { user: string; pass: string } | null = null) {
  return {
    provider: "smtp" as const,
    host,
    port,
    secure: false,
    // The fake server offers no STARTTLS; a real one with a login must (`requireTls` defaults on then).
    requireTls: false,
    rejectUnauthorized: true,
    caFile: null,
    auth,
  };
}

function mailerFor(server: FakeSmtpServer, auth: { user: string; pass: string } | null = null) {
  return createMailer({
    transport: smtpTo(server.host, server.port, auth),
    from: parseMailbox(FROM, "EMAIL_FROM"),
    replyTo: null,
    logMessageBodies: false,
  });
}

/** Hands messages straight to the mailer, as the API's email worker does. */
function directSender(mailer: Mailer): MailSender {
  return {
    send: async (message) => {
      await mailer.send(message);
    },
  };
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
    const mailer = mailerFor(smtp);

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
    const mailer = mailerFor(smtp);
    const content = verificationEmail({
      brand: DEFAULT_BRANDING,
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
    const mailer = mailerFor(smtp, { user: "mailer", pass: "p@ss word" });

    await mailer.send(MESSAGE);

    expect(smtp.messages[0]?.authenticatedAs).toEqual({ user: "mailer", pass: "p@ss word" });
  });

  it("rejects when the login is wrong, and delivers nothing", async () => {
    smtp = await startFakeSmtpServer({ credentials: { user: "mailer", pass: "right" } });
    const mailer = mailerFor(smtp, { user: "mailer", pass: "wrong" });

    const failure = await failureOf(mailer.send(MESSAGE));

    expect(failure).toMatchObject({ responseCode: 535 });
    expect(smtp.messages).toEqual([]);
  });

  it("rejects when the server needs a login and none was configured", async () => {
    smtp = await startFakeSmtpServer({ credentials: { user: "mailer", pass: "right" } });
    const mailer = mailerFor(smtp);

    expect(await failureOf(mailer.send(MESSAGE))).toMatchObject({ responseCode: 530 });
  });

  it("rejects when the server refuses the recipient", async () => {
    smtp = await startFakeSmtpServer({ refuseRecipients: ["ada@example.com"] });
    const mailer = mailerFor(smtp);

    expect(await failureOf(mailer.send(MESSAGE))).toMatchObject({ responseCode: 550 });
    expect(smtp.messages).toEqual([]);
  });

  it("rejects when nothing is listening", async () => {
    const closed = await startFakeSmtpServer();
    const { host, port } = closed;
    await closed.close();
    const mailer = createMailer({
      transport: smtpTo(host, port),
      from: parseMailbox(FROM, "EMAIL_FROM"),
      replyTo: null,
      logMessageBodies: false,
    });

    expect(await failureOf(mailer.send(MESSAGE))).toBeInstanceOf(Error);
    expect(await failureOf(mailer.verify())).toBeInstanceOf(Error);
  });
});

describe("SMTP TLS (CFGP-06)", () => {
  it("reads a private CA from SMTP_CA_FILE and still delivers", async () => {
    smtp = await startFakeSmtpServer();
    const directory = await mkdtemp(path.join(tmpdir(), "smtp-ca-"));
    const caFile = path.join(directory, "ca.pem");
    await writeFile(caFile, "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n");
    const mailer = createMailer({
      transport: { ...smtpTo(smtp.host, smtp.port), caFile },
      from: parseMailbox(FROM, "EMAIL_FROM"),
      replyTo: null,
      logMessageBodies: false,
    });

    await mailer.send(MESSAGE);

    expect(smtp.messages).toHaveLength(1);
    await rm(directory, { recursive: true });
  });


  it("with requireTls, refuses to log in to a server that does not upgrade with STARTTLS", async () => {
    smtp = await startFakeSmtpServer({ credentials: { user: "mailer", pass: "right" } });
    const mailer = createMailer({
      transport: { ...smtpTo(smtp.host, smtp.port, { user: "mailer", pass: "right" }), requireTls: true },
      from: parseMailbox(FROM, "EMAIL_FROM"),
      replyTo: null,
      logMessageBodies: false,
    });

    expect(await failureOf(mailer.send(MESSAGE))).toBeInstanceOf(Error);
    expect(smtp.messages).toEqual([]);
  });
});

describe("the emails Better-Auth asks for", () => {
  it("arrive through SMTP: a verification link, a reset link and an invitation", async () => {
    smtp = await startFakeSmtpServer();
    const emails = createAuthEmails({
      mailer: directSender(mailerFor(smtp)),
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
    const bySubject = new Map(smtp.messages.map((message) => [message.headers.subject, message] as const));
    expect(bySubject.get("Verify your email for Vidcastx")?.parts[0]?.body).toContain(
      "https://api.example.com/verify?t=1",
    );
    expect(bySubject.get("Reset your Vidcastx password")?.parts[0]?.body).toContain(
      "https://app.example.com/reset/xyz",
    );
    const invitation = bySubject.get("Ada invited you to Acme on Vidcastx");
    expect(invitation?.recipients).toEqual(["grace@example.com"]);
    expect(invitation?.parts[0]?.body).toContain("https://app.example.com/accept-invitation/inv%201%2F2");
  });

  it("reject when the message cannot be handed over, so the caller knows no email will come", async () => {
    const emails = createAuthEmails({
      mailer: { send: () => Promise.reject(new Error("Redis is unreachable")) },
      appUrl: "https://app.example.com",
    });

    await expect(
      emails.sendVerificationEmail({ user: { email: "ada@example.com" }, url: "https://api.example.com/verify?t=1" }),
    ).rejects.toThrow("Redis is unreachable");
  });

  it("verify the connection and the login without sending", async () => {
    smtp = await startFakeSmtpServer({ credentials: { user: "mailer", pass: "right" } });

    expect(await mailerFor(smtp, { user: "mailer", pass: "right" }).verify()).toBe("verified");
    expect(await failureOf(mailerFor(smtp, { user: "mailer", pass: "wrong" }).verify())).toMatchObject({
      responseCode: 535,
    });
    expect(smtp.messages).toEqual([]);
  });
});
