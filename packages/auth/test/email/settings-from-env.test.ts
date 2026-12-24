import type { MockInstance } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMailer, resolveEmailSettings } from "../../src/email";
import { authEnv } from "../../src/env";

/** The same chain the API runs at startup: validated env → settings → mailer. */
function mailerFromEnvironment() {
  const settings = resolveEmailSettings(authEnv());
  const mailer = createMailer({
    transport: settings.transport,
    from: settings.from,
    replyTo: settings.replyTo,
    logMessageBodies: false,
  });
  return { settings, mailer };
}

beforeEach(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "a-secret");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:4001");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("without SMTP_HOST or EMAIL_PROVIDER", () => {
  let warn: MockInstance<Console["warn"]>;
  beforeEach(() => {
    vi.stubEnv("SMTP_HOST", "");
    vi.stubEnv("EMAIL_PROVIDER", "");
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    warn.mockRestore();
  });

  it("only logs the email, and sign-ups do not wait for verification", async () => {
    const { settings, mailer } = mailerFromEnvironment();

    await mailer.send({ to: "ada@example.com", subject: "Verify your email", text: "link", html: "<p>link</p>" });

    expect(mailer.mode).toBe("log");
    expect(settings.verificationRequired).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      '[email] Email is not configured, so this email was not sent: "Verify your email"',
    );
  });
});

describe("with SMTP_HOST", () => {
  beforeEach(() => {
    vi.stubEnv("EMAIL_FROM", "Studio <studio@videos.test>");
  });

  it("sends through SMTP, on port 587 with STARTTLS when offered, and requires verification", () => {
    vi.stubEnv("SMTP_HOST", "smtp.videos.test");

    const { settings, mailer } = mailerFromEnvironment();

    expect(mailer.mode).toBe("smtp");
    expect(settings.transport).toMatchObject({ host: "smtp.videos.test", port: 587, secure: false, auth: null });
    expect(settings.verificationRequired).toBe(true);
  });

  it("reads port, TLS, login, sender, Reply-To and the verification switch from the environment", () => {
    vi.stubEnv("SMTP_HOST", "smtp.videos.test");
    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("SMTP_SECURE", "true");
    vi.stubEnv("SMTP_USER", "mailer");
    vi.stubEnv("SMTP_PASSWORD", "pw");
    vi.stubEnv("SMTP_TLS_REJECT_UNAUTHORIZED", "false");
    vi.stubEnv("EMAIL_REPLY_TO", "help@videos.test");
    vi.stubEnv("EMAIL_VERIFICATION_REQUIRED", "false");

    const { settings } = mailerFromEnvironment();

    expect(settings.transport).toEqual({
      provider: "smtp",
      host: "smtp.videos.test",
      port: 465,
      secure: true,
      requireTls: true,
      rejectUnauthorized: false,
      caFile: null,
      auth: { user: "mailer", pass: "pw" },
    });
    expect(settings.from).toEqual({ name: "Studio", address: "studio@videos.test" });
    expect(settings.replyTo).toEqual({ name: null, address: "help@videos.test" });
    expect(settings.verificationRequired).toBe(false);
  });

  it("refuses a login without a password", () => {
    vi.stubEnv("SMTP_HOST", "smtp.videos.test");
    vi.stubEnv("SMTP_USER", "mailer");

    expect(() => mailerFromEnvironment()).toThrow("SMTP_USER and SMTP_PASSWORD must be set together");
  });

  it("refuses a port that is not a port number", () => {
    vi.stubEnv("SMTP_HOST", "smtp.videos.test");
    vi.stubEnv("SMTP_PORT", "70000");

    expect(() => authEnv()).toThrow();
  });
});

describe("with an API provider", () => {
  it("reads the provider, its key and the Mailgun domain", () => {
    vi.stubEnv("EMAIL_PROVIDER", "mailgun");
    vi.stubEnv("EMAIL_API_KEY", "mg-key");
    vi.stubEnv("MAILGUN_DOMAIN", "mg.videos.test");
    vi.stubEnv("EMAIL_FROM", "Studio <studio@videos.test>");

    const { settings, mailer } = mailerFromEnvironment();

    expect(mailer.mode).toBe("mailgun");
    expect(settings.transport).toEqual({
      provider: "mailgun",
      apiKey: "mg-key",
      baseUrl: "https://api.mailgun.net",
      domain: "mg.videos.test",
    });
  });

  it("refuses an unknown provider and a logo that is not https", () => {
    vi.stubEnv("EMAIL_PROVIDER", "carrier-pigeon");
    expect(() => authEnv()).toThrow();
    vi.stubEnv("EMAIL_PROVIDER", "");
    vi.stubEnv("EMAIL_LOGO_URL", "http://cdn.videos.test/logo.png");
    expect(() => authEnv()).toThrow();
  });
});
