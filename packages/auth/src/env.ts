import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

import { withFileSecrets } from "@vidcastx/env-files";

/**
 * Factory for the auth env schema. Consumer apps call this inside their own
 * `createEnv({ extends: [authEnv()] })` to compose validation.
 */
export function authEnv() {
  return createEnv({
    server: {
      BETTER_AUTH_SECRET: z.string().min(1),
      BETTER_AUTH_URL: z.url(),
      // OAuth providers are optional: a provider is enabled only when both its
      // id and secret are set. Without any, email + password is the only sign-in.
      GITHUB_CLIENT_ID: z.string().min(1).optional(),
      GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
      DISCORD_CLIENT_ID: z.string().min(1).optional(),
      DISCORD_CLIENT_SECRET: z.string().min(1).optional(),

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
