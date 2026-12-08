import type { MockInstance } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMailer, resolveEmailSettings } from "../../src/email";
import { authEnv } from "../../src/env";

/** The same chain the API runs at startup: validated env → settings → mailer. */
function mailerFromEnvironment() {
  const settings = resolveEmailSettings(authEnv());
  return { settings, mailer: createMailer({ smtp: settings.smtp, from: settings.from, logMessageBodies: false }) };
}

beforeEach(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "a-secret");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:4001");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("without SMTP_HOST", () => {
  let warn: MockInstance<Console["warn"]>;
  beforeEach(() => {
    vi.stubEnv("SMTP_HOST", "");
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
      '[email] SMTP is not configured, so this email was not sent: "Verify your email"',
    );
  });
});

describe("with SMTP_HOST", () => {
  it("sends through SMTP, on port 587 without TLS unless told otherwise, and requires verification", () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.com");

    const { settings, mailer } = mailerFromEnvironment();

    expect(mailer.mode).toBe("smtp");
    expect(settings.smtp).toEqual({ host: "smtp.example.com", port: 587, secure: false, auth: null });
    expect(settings.verificationRequired).toBe(true);
  });

  it("reads port, TLS, login, sender and the verification switch from the environment", () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.com");
    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("SMTP_SECURE", "true");
    vi.stubEnv("SMTP_USER", "mailer");
    vi.stubEnv("SMTP_PASSWORD", "pw");
    vi.stubEnv("EMAIL_FROM", "Studio <studio@example.com>");
    vi.stubEnv("EMAIL_VERIFICATION_REQUIRED", "false");

    const { settings } = mailerFromEnvironment();

    expect(settings).toEqual({
      smtp: { host: "smtp.example.com", port: 465, secure: true, auth: { user: "mailer", pass: "pw" } },
      from: "Studio <studio@example.com>",
      verificationRequired: false,
    });
  });

  it("refuses a login without a password", () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.com");
    vi.stubEnv("SMTP_USER", "mailer");

    expect(() => mailerFromEnvironment()).toThrow("SMTP_USER and SMTP_PASSWORD must be set together");
  });

  it("refuses a port that is not a port number", () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.com");
    vi.stubEnv("SMTP_PORT", "70000");

    expect(() => authEnv()).toThrow();
  });
});
