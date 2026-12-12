import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

import { withFileSecrets } from "@vidcastx/env-files";

import { EMAIL_PROVIDERS } from "./email/settings";
import { signingSecret } from "./secret";

/** Production refuses short and example signing secrets; development and tests take any value. */
const production = process.env.NODE_ENV === "production";

export { signingSecret } from "./secret";

/**
 * Factory for the auth env schema. Consumer apps call this inside their own
 * `createEnv({ extends: [authEnv()] })` to compose validation.
 */
export function authEnv() {
  return createEnv({
    server: {
      BETTER_AUTH_SECRET: signingSecret(production),
      BETTER_AUTH_URL: z.url(),
      // Who may create an account: `open` (anyone) or `invite-only` (the first
      // account, then only people with a live invitation; only owners create
      // organizations).
      SIGN_UP_MODE: z.enum(["open", "invite-only"]).default("open"),
      // Email and password sign-in. false leaves only the OAuth providers, so
      // at least one must be configured (the API refuses to start otherwise).
      PASSWORD_SIGN_IN_ENABLED: z.stringbool().default(true),
      // Comma-separated email domains new accounts may use, e.g.
      // `example.com,*.example.org` (`*.` also matches subdomains). Unset: any.
      // An invited address is always let in.
      SIGN_UP_ALLOWED_DOMAINS: z
        .string()
        .optional()
        .transform((value) =>
          (value ?? "")
            .split(",")
            .map((domain) => domain.trim())
            .filter(Boolean),
        )
        .pipe(z.array(z.string().regex(/^@?(\*\.)?[a-z0-9.-]+\.[a-z]{2,}$/i, "a domain such as example.com"))),
      // Comma-separated addresses of the instance administrators: they list,
      // suspend and remove users and organizations from /admin once they sign
      // in with that address verified.
      INSTANCE_ADMIN_EMAILS: z
        .string()
        .optional()
        .transform((value) =>
          (value ?? "")
            .split(",")
            .map((email) => email.trim().toLowerCase())
            .filter(Boolean),
        )
        .pipe(z.array(z.email())),
      // OAuth providers are optional: a provider is enabled only when both its
      // id and secret are set. Without any, email + password is the only sign-in.
      GITHUB_CLIENT_ID: z.string().min(1).optional(),
      GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
      DISCORD_CLIENT_ID: z.string().min(1).optional(),
      DISCORD_CLIENT_SECRET: z.string().min(1).optional(),
      GOOGLE_CLIENT_ID: z.string().min(1).optional(),
      GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),

      // A session ends after this many days without use; each use (at most
      // once per SESSION_UPDATE_AGE_HOURS) starts the count again.
      SESSION_MAX_AGE_DAYS: z.coerce.number().int().min(1).max(365).default(7),
      SESSION_UPDATE_AGE_HOURS: z.coerce.number().int().min(0).max(720).default(24),

      // Refuse new passwords found in Have I Been Pwned (k-anonymity: only a
      // 5-character hash prefix leaves the server). Needs internet access.
      PASSWORD_BREACH_CHECK: z.stringbool().default(false),

      // Captcha on sign-up, sign-in and password reset. Off unless all three are set.
      CAPTCHA_PROVIDER: z.enum(["turnstile", "hcaptcha"]).optional(),
      CAPTCHA_SITE_KEY: z.string().min(1).optional(),
      CAPTCHA_SECRET_KEY: z.string().min(1).optional(),

      // Outgoing email (verification, password reset, invitations, security notices).
      // How mail leaves: `smtp`, a provider's HTTP API (`resend`, `postmark`, `sendgrid`,
      // `mailgun`) or `log` (nothing is sent). Unset: `smtp` when SMTP_HOST is set, else `log`.
      EMAIL_PROVIDER: z.enum(EMAIL_PROVIDERS).optional(),
      // The provider's API key (Resend, Postmark server token, SendGrid, Mailgun).
      EMAIL_API_KEY: z.string().min(1).optional(),
      // The provider's API origin, for Mailgun's EU region (https://api.eu.mailgun.net) or a proxy.
      EMAIL_API_BASE_URL: z.url().optional(),
      // The Mailgun sending domain, e.g. mg.example.com.
      MAILGUN_DOMAIN: z.string().min(1).optional(),
      SMTP_HOST: z.string().min(1).optional(),
      SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
      // Set both or neither. Omit for servers that need no login (e.g. Mailpit).
      SMTP_USER: z.string().min(1).optional(),
      SMTP_PASSWORD: z.string().min(1).optional(),
      // true = TLS from the first byte (typically port 465); false = STARTTLS (587, 25).
      SMTP_SECURE: z.stringbool().default(false),
      // Refuse to send unless the server upgrades with STARTTLS. Unset: on when SMTP_USER is set.
      SMTP_REQUIRE_TLS: z.stringbool().optional(),
      // Check the SMTP server's certificate. false only for a relay with a self-signed certificate.
      SMTP_TLS_REJECT_UNAUTHORIZED: z.stringbool().default(true),
      // A PEM file with the CA that signed the SMTP server's certificate (a private CA).
      SMTP_CA_FILE: z.string().min(1).optional(),
      // The From header, e.g. `Vidcastx <no-reply@videos.example.com>`. Required once mail is sent.
      EMAIL_FROM: z.string().min(3).optional(),
      // Where replies go, e.g. a support mailbox. Unset: no Reply-To header.
      EMAIL_REPLY_TO: z.string().min(3).optional(),
      // Branding: the product name in every subject and footer, a logo, a footer line.
      EMAIL_PRODUCT_NAME: z.string().min(1).max(100).optional(),
      EMAIL_LOGO_URL: z.url({ protocol: /^https$/ }).optional(),
      EMAIL_FOOTER_TEXT: z.string().min(1).max(500).optional(),
      // Whether email/password users must verify their address before signing in.
      // Unset: required when email is sent (any provider but `log`), off otherwise,
      // so a self-host without email can still sign up. Setting true in log mode
      // locks new users out (the link only reaches the API log).
      EMAIL_VERIFICATION_REQUIRED: z.stringbool().optional(),
    },

    clientPrefix: "PUBLIC_",
    client: {},

    runtimeEnv: withFileSecrets(process.env),
    emptyStringAsUndefined: true,
    skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  });
}
