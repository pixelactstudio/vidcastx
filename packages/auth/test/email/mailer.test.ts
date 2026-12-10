import type { MockInstance } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MailMessage, MailTransport, SmtpTransportOptions, SmtpTransportSettings } from "../../src/email";
import {
  createMailer,
  formatMailbox,
  isPermanentEmailFailure,
  parseMailbox,
  resolveEmailSettings,
} from "../../src/email";

const MESSAGE: MailMessage = {
  to: "ada@example.com",
  subject: "Verify your email",
  text: "Open https://example.com/verify?token=secret-token",
  html: "<p>hi</p>",
};
const FROM = { name: "Vidcastx", address: "no-reply@videos.test" };
const SENDING = { EMAIL_FROM: "Vidcastx <no-reply@videos.test>" };

describe("resolveEmailSettings", () => {
  it("logs, with verification off, when nothing is set", () => {
    const settings = resolveEmailSettings({});
    expect(settings.transport).toEqual({ provider: "log" });
    expect(settings.from).toEqual({ name: "Vidcastx", address: "no-reply@localhost" });
    expect(settings.replyTo).toBeNull();
    expect(settings.verificationRequired).toBe(false);
  });

  it("turns verification on as soon as mail is sent", () => {
    const settings = resolveEmailSettings({ ...SENDING, SMTP_HOST: "smtp.videos.test" });
    expect(settings.transport).toEqual({
      provider: "smtp",
      host: "smtp.videos.test",
      port: 587,
      secure: false,
      requireTls: false,
      rejectUnauthorized: true,
      caFile: null,
      auth: null,
    });
    expect(settings.verificationRequired).toBe(true);
  });

  it("lets EMAIL_VERIFICATION_REQUIRED override the default either way", () => {
    expect(
      resolveEmailSettings({ ...SENDING, SMTP_HOST: "smtp.videos.test", EMAIL_VERIFICATION_REQUIRED: false }),
    ).toMatchObject({ verificationRequired: false });
    expect(resolveEmailSettings({ EMAIL_VERIFICATION_REQUIRED: true })).toMatchObject({ verificationRequired: true });
  });

  it("lets EMAIL_PROVIDER=log keep mail in the log even with SMTP_HOST set", () => {
    expect(resolveEmailSettings({ SMTP_HOST: "smtp.videos.test", EMAIL_PROVIDER: "log" }).transport).toEqual({
      provider: "log",
    });
  });

  it("rejects a username without a password and the reverse", () => {
    expect(() => resolveEmailSettings({ ...SENDING, SMTP_HOST: "h", SMTP_USER: "user" })).toThrow(TypeError);
    expect(() => resolveEmailSettings({ ...SENDING, SMTP_HOST: "h", SMTP_PASSWORD: "pw" })).toThrow(TypeError);
  });
});

describe("SMTP TLS (CFGP-06)", () => {
  it("requires STARTTLS once a login is set, so the password never crosses a plain connection", () => {
    const settings = resolveEmailSettings({
      ...SENDING,
      SMTP_HOST: "smtp.videos.test",
      SMTP_USER: "user",
      SMTP_PASSWORD: "pw",
    });
    expect(settings.transport).toMatchObject({ provider: "smtp", secure: false, requireTls: true });
  });

  it("lets SMTP_REQUIRE_TLS, SMTP_TLS_REJECT_UNAUTHORIZED and SMTP_CA_FILE override the defaults", () => {
    const settings = resolveEmailSettings({
      ...SENDING,
      SMTP_HOST: "relay.internal",
      SMTP_USER: "user",
      SMTP_PASSWORD: "pw",
      SMTP_REQUIRE_TLS: false,
      SMTP_TLS_REJECT_UNAUTHORIZED: false,
      SMTP_CA_FILE: "/etc/ssl/private-ca.pem",
    });
    expect(settings.transport).toMatchObject({
      requireTls: false,
      rejectUnauthorized: false,
      caFile: "/etc/ssl/private-ca.pem",
    });
  });
});

describe("EMAIL_FROM and EMAIL_REPLY_TO (CFGP-04)", () => {
  it("requires EMAIL_FROM once mail is sent", () => {
    expect(() => resolveEmailSettings({ SMTP_HOST: "smtp.videos.test" })).toThrow("EMAIL_FROM is required");
    expect(() => resolveEmailSettings({ EMAIL_PROVIDER: "resend", EMAIL_API_KEY: "k" })).toThrow(
      "EMAIL_FROM is required",
    );
  });

  it("refuses a value that is not an address", () => {
    expect(() => resolveEmailSettings({ SMTP_HOST: "h", EMAIL_FROM: "Vidcastx" })).toThrow("EMAIL_FROM must be");
    expect(() => resolveEmailSettings({ SMTP_HOST: "h", EMAIL_FROM: "Vidcastx <no-reply>" })).toThrow(
      "EMAIL_FROM must be",
    );
  });

  it("refuses a placeholder domain in production, and allows it while developing", () => {
    const placeholder = { SMTP_HOST: "h", EMAIL_FROM: "Vidcastx <no-reply@example.com>" };
    expect(() => resolveEmailSettings({ ...placeholder, NODE_ENV: "production" })).toThrow("example.com");
    expect(() =>
      resolveEmailSettings({ SMTP_HOST: "h", EMAIL_FROM: "no-reply@localhost", NODE_ENV: "production" }),
    ).toThrow("localhost");
    expect(resolveEmailSettings({ ...placeholder, NODE_ENV: "development" }).from.address).toBe("no-reply@example.com");
  });

  it("reads an optional Reply-To mailbox", () => {
    const settings = resolveEmailSettings({ ...SENDING, SMTP_HOST: "h", EMAIL_REPLY_TO: "Support <help@videos.test>" });
    expect(settings.replyTo).toEqual({ name: "Support", address: "help@videos.test" });
    expect(() => resolveEmailSettings({ EMAIL_REPLY_TO: "nobody" })).toThrow("EMAIL_REPLY_TO must be");
  });
});

describe("branding (CFGP-07)", () => {
  it("defaults to Vidcastx without a logo or footer", () => {
    expect(resolveEmailSettings({}).branding).toEqual({ productName: "Vidcastx", logoUrl: null, footerText: null });
  });

  it("reads the product name, logo and footer line", () => {
    const settings = resolveEmailSettings({
      EMAIL_PRODUCT_NAME: " Acme Video ",
      EMAIL_LOGO_URL: "https://cdn.acme.test/logo.png",
      EMAIL_FOOTER_TEXT: "Acme Inc., 1 Main St",
    });
    expect(settings.branding).toEqual({
      productName: "Acme Video",
      logoUrl: "https://cdn.acme.test/logo.png",
      footerText: "Acme Inc., 1 Main St",
    });
  });
});

describe("mailboxes", () => {
  it("parses a bare address, a named one and a quoted name", () => {
    expect(parseMailbox("a@b.test", "X")).toEqual({ name: null, address: "a@b.test" });
    expect(parseMailbox("Ada Lovelace <a@b.test>", "X")).toEqual({ name: "Ada Lovelace", address: "a@b.test" });
    expect(parseMailbox('"Videos, Inc." <a@b.test>', "X")).toEqual({ name: "Videos, Inc.", address: "a@b.test" });
    expect(parseMailbox(String.raw`"Say \"hi\"" <a@b.test>`, "X")).toEqual({ name: 'Say "hi"', address: "a@b.test" });
    expect(parseMailbox("<a@b.test>", "X")).toEqual({ name: null, address: "a@b.test" });
  });

  it("quotes a name that holds header punctuation", () => {
    expect(formatMailbox({ name: "Vidcastx", address: "a@b.test" })).toBe("Vidcastx <a@b.test>");
    expect(formatMailbox({ name: "Videos, Inc.", address: "a@b.test" })).toBe('"Videos, Inc." <a@b.test>');
    expect(formatMailbox({ name: null, address: "a@b.test" })).toBe("a@b.test");
  });
});

function fakeTransport() {
  const created: SmtpTransportOptions[] = [];
  const sent: Parameters<MailTransport["sendMail"]>[0][] = [];
  let failWith: Error | null = null;
  const transport: MailTransport = {
    sendMail: (message) => {
      if (failWith) return Promise.reject(failWith);
      sent.push(message);
      return Promise.resolve({ messageId: "<smtp-1@videos.test>" });
    },
    verify: () => (failWith ? Promise.reject(failWith) : Promise.resolve(true)),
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

describe("createMailer with SMTP", () => {
  const smtp: SmtpTransportSettings = {
    provider: "smtp",
    host: "smtp.videos.test",
    port: 465,
    secure: true,
    requireTls: false,
    rejectUnauthorized: true,
    caFile: null,
    auth: { user: "u", pass: "p" },
  };

  it("builds an SMTP transport from the settings and sends with From and Reply-To", async () => {
    const fake = fakeTransport();
    const mailer = createMailer(
      { transport: smtp, from: FROM, replyTo: { name: null, address: "help@videos.test" }, logMessageBodies: false },
      { createTransport: fake.createTransport },
    );

    expect(mailer.mode).toBe("smtp");
    expect(fake.created).toEqual([
      {
        host: "smtp.videos.test",
        port: 465,
        secure: true,
        requireTLS: false,
        tls: { rejectUnauthorized: true },
        auth: { user: "u", pass: "p" },
      },
    ]);

    expect(await mailer.send(MESSAGE)).toEqual({ messageId: "<smtp-1@videos.test>" });
    expect(fake.sent).toEqual([{ ...MESSAGE, from: "Vidcastx <no-reply@videos.test>", replyTo: "help@videos.test" }]);
  });

  it("omits auth for servers that need no login, and reads a private CA from its file", () => {
    const fake = fakeTransport();
    createMailer(
      {
        transport: { ...smtp, auth: null, requireTls: true, caFile: "/ca.pem" },
        from: FROM,
        replyTo: null,
        logMessageBodies: false,
      },
      { createTransport: fake.createTransport, readFile: (path) => `PEM from ${path}` },
    );
    expect(fake.created[0]).toEqual({
      host: "smtp.videos.test",
      port: 465,
      secure: true,
      requireTLS: true,
      tls: { rejectUnauthorized: true, ca: "PEM from /ca.pem" },
    });
  });

  it("rejects when the server refuses the message, and verify reports it too", async () => {
    const fake = fakeTransport();
    const mailer = createMailer(
      { transport: smtp, from: FROM, replyTo: null, logMessageBodies: false },
      { createTransport: fake.createTransport },
    );
    fake.failNextWith(new Error("connection refused"));
    await expect(mailer.send(MESSAGE)).rejects.toThrow("connection refused");
    await expect(mailer.verify()).rejects.toThrow("connection refused");
  });

  it("verifies the connection without sending", async () => {
    const fake = fakeTransport();
    const mailer = createMailer(
      { transport: smtp, from: FROM, replyTo: null, logMessageBodies: false },
      { createTransport: fake.createTransport },
    );
    expect(await mailer.verify()).toBe("verified");
    expect(fake.sent).toEqual([]);
  });
});

describe("isPermanentEmailFailure with SMTP replies", () => {
  it("treats 5xx replies as permanent and 4xx or network errors as worth retrying", () => {
    expect(isPermanentEmailFailure(Object.assign(new Error("no such user"), { responseCode: 550 }))).toBe(true);
    expect(isPermanentEmailFailure(Object.assign(new Error("try later"), { responseCode: 421 }))).toBe(false);
    expect(isPermanentEmailFailure(new Error("ECONNREFUSED"))).toBe(false);
  });
});

function logMailer(logMessageBodies: boolean) {
  return createMailer({ transport: { provider: "log" }, from: FROM, replyTo: null, logMessageBodies });
}

describe("createMailer in log mode", () => {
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
    const mailer = logMailer(false);
    expect(mailer.mode).toBe("log");
    expect(await mailer.send(MESSAGE)).toEqual({ messageId: null });
    expect(await mailer.verify()).toBe("skipped");
    expect(logged()).toContain("Email is not configured");
    expect(logged()).toContain("Verify your email");
  });

  it("keeps the recipient and the one-time link out of the log by default", async () => {
    await logMailer(false).send(MESSAGE);
    expect(logged()).not.toContain("ada@example.com");
    expect(logged()).not.toContain("secret-token");
  });

  it("prints the whole message, link included, when body logging is on (development)", async () => {
    await logMailer(true).send(MESSAGE);
    expect(logged()).toContain("ada@example.com");
    expect(logged()).toContain("https://example.com/verify?token=secret-token");
  });
});
