import type { MailMessage, MailTransport, SmtpTransportOptions } from "@vidcastx/auth/email";
import type { MockInstance } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMailer, resolveEmailSettings } from "@vidcastx/auth/email";

const MESSAGE: MailMessage = {
  to: "ada@example.com",
  subject: "Verify your email",
  text: "Open https://example.com/verify?token=secret-token",
  html: "<p>hi</p>",
};

describe("resolveEmailSettings", () => {
  it("has no SMTP and verification off when nothing is set", () => {
    expect(resolveEmailSettings({})).toEqual({
      smtp: null,
      from: "VidcastX <no-reply@localhost>",
      verificationRequired: false,
    });
  });

  it("turns verification on as soon as SMTP is configured", () => {
    const settings = resolveEmailSettings({ SMTP_HOST: "smtp.example.com", EMAIL_FROM: "Me <me@example.com>" });
    expect(settings.smtp).toEqual({ host: "smtp.example.com", port: 587, secure: false, auth: null });
    expect(settings.from).toBe("Me <me@example.com>");
    expect(settings.verificationRequired).toBe(true);
  });

  it("lets EMAIL_VERIFICATION_REQUIRED override the default either way", () => {
    expect(resolveEmailSettings({ SMTP_HOST: "smtp.example.com", EMAIL_VERIFICATION_REQUIRED: false })).toMatchObject({
      verificationRequired: false,
    });
    expect(resolveEmailSettings({ EMAIL_VERIFICATION_REQUIRED: true })).toMatchObject({ verificationRequired: true });
  });

  it("passes port, TLS and credentials through", () => {
    const settings = resolveEmailSettings({
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: 465,
      SMTP_SECURE: true,
      SMTP_USER: "user",
      SMTP_PASSWORD: "pw",
    });
    expect(settings.smtp).toEqual({
      host: "smtp.example.com",
      port: 465,
      secure: true,
      auth: { user: "user", pass: "pw" },
    });
  });

  it("rejects a username without a password and the reverse", () => {
    expect(() => resolveEmailSettings({ SMTP_HOST: "h", SMTP_USER: "user" })).toThrow(TypeError);
    expect(() => resolveEmailSettings({ SMTP_HOST: "h", SMTP_PASSWORD: "pw" })).toThrow(TypeError);
  });
});

function fakeTransport() {
  const created: SmtpTransportOptions[] = [];
  const sent: (MailMessage & { from: string })[] = [];
  let failWith: Error | null = null;
  const transport: MailTransport = {
    sendMail: (message) => {
      if (failWith) return Promise.reject(failWith);
      sent.push(message);
      return Promise.resolve({});
    },
  };
  return {
    created,
    sent,
    failNextWith: (error: Error) => (failWith = error),
    createTransport: (options: SmtpTransportOptions) => {
      created.push(options);
      return transport;
    },
  };
}

describe("createMailer with SMTP configured", () => {
  const smtp = { host: "smtp.example.com", port: 465, secure: true, auth: { user: "u", pass: "p" } };

  it("builds an SMTP transport from the settings and sends with the From address", async () => {
    const fake = fakeTransport();
    const mailer = createMailer(
      { smtp, from: "VidcastX <no-reply@example.com>", logMessageBodies: false },
      { createTransport: fake.createTransport },
    );

    expect(mailer.mode).toBe("smtp");
    expect(fake.created).toEqual([
      { host: "smtp.example.com", port: 465, secure: true, auth: { user: "u", pass: "p" } },
    ]);

    await mailer.send(MESSAGE);
    expect(fake.sent).toEqual([{ ...MESSAGE, from: "VidcastX <no-reply@example.com>" }]);
  });

  it("omits auth for servers that need no login", () => {
    const fake = fakeTransport();
    createMailer(
      { smtp: { ...smtp, auth: null }, from: "a@b.c", logMessageBodies: false },
      { createTransport: fake.createTransport },
    );
    expect(fake.created[0]).toEqual({ host: "smtp.example.com", port: 465, secure: true });
  });

  it("rejects when the server refuses the message", async () => {
    const fake = fakeTransport();
    const mailer = createMailer(
      { smtp, from: "a@b.c", logMessageBodies: false },
      { createTransport: fake.createTransport },
    );
    fake.failNextWith(new Error("connection refused"));
    let failure: unknown = null;
    try {
      await mailer.send(MESSAGE);
    } catch (error) {
      failure = error;
    }
    expect(failure).toMatchObject({ message: "connection refused" });
  });
});

describe("createMailer without SMTP", () => {
  let warn: MockInstance<Console["warn"]>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    warn.mockRestore();
  });

  function logged(): string {
    return warn.mock.calls.map((call) => call.join(" ")).join("\n");
  }

  it("logs instead of sending and keeps working", async () => {
    const mailer = createMailer({ smtp: null, from: "a@b.c", logMessageBodies: false });
    expect(mailer.mode).toBe("log");
    await mailer.send(MESSAGE);
    expect(logged()).toContain("SMTP is not configured");
    expect(logged()).toContain("Verify your email");
  });

  it("keeps the recipient and the one-time link out of the log by default", async () => {
    await createMailer({ smtp: null, from: "a@b.c", logMessageBodies: false }).send(MESSAGE);
    expect(logged()).not.toContain("ada@example.com");
    expect(logged()).not.toContain("secret-token");
  });

  it("prints the whole message, link included, when body logging is on (development)", async () => {
    await createMailer({ smtp: null, from: "a@b.c", logMessageBodies: true }).send(MESSAGE);
    expect(logged()).toContain("ada@example.com");
    expect(logged()).toContain("https://example.com/verify?token=secret-token");
  });
});
