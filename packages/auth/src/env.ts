import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

import { withFileSecrets } from "@vidcastx/env-files";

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

      // Outgoing email (verification, password reset, invitations). Leave
      // SMTP_HOST unset and emails are logged instead of sent.
      SMTP_HOST: z.string().min(1).optional(),
      SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
      // Set both or neither. Omit for servers that need no login (e.g. Mailpit).
      SMTP_USER: z.string().min(1).optional(),
      SMTP_PASSWORD: z.string().min(1).optional(),
      // true = TLS from the first byte (typically port 465); false = STARTTLS when offered (587, 25).
      SMTP_SECURE: z.stringbool().default(false),
      // The From header, e.g. `Vidcastx <no-reply@example.com>`.
      EMAIL_FROM: z.string().min(3).optional(),
      // Whether email/password users must verify their address before signing in.
      // Unset: required when SMTP_HOST is set, off otherwise, so a self-host
      // without SMTP can still sign up. Setting true without SMTP locks new
      // users out (the link only reaches the API log).
      EMAIL_VERIFICATION_REQUIRED: z.stringbool().optional(),
    },

    clientPrefix: "PUBLIC_",
    client: {},

    runtimeEnv: withFileSecrets(process.env),
    emptyStringAsUndefined: true,
    skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  });
}
