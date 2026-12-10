import { initAuth } from "@vidcastx/auth";

import { emailSettings } from "../email/mailer";
import { queuedMailSender } from "../email/sender";
import { env } from "../env";
import { authLogLevel } from "../lib/request-logger";

/**
 * The web app's origin: the first trusted origin, which is where invitation links lead.
 * Env validation guarantees one; the fallback only applies when it is skipped
 * (SKIP_ENV_VALIDATION, as in the OpenAPI export), where env values are undefined.
 */
// oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped
const appOrigin = env.TRUSTED_ORIGINS?.[0] ?? "http://localhost:4000";

/**
 * The concrete Better Auth server instance for the API. All env-dependent
 * config is read here and passed into the framework-agnostic factory so the
 * `@vidcastx/auth` package itself stays env-free.
 */
export const auth = initAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: env.TRUSTED_ORIGINS,
  githubClientId: env.GITHUB_CLIENT_ID,
  githubClientSecret: env.GITHUB_CLIENT_SECRET,
  discordClientId: env.DISCORD_CLIENT_ID,
  discordClientSecret: env.DISCORD_CLIENT_SECRET,
  email: {
    // Emails are queued; the email worker delivers them with retries.
    mailer: queuedMailSender(),
    branding: emailSettings.branding,
    appUrl: appOrigin.replace(/\/+$/, ""),
    verificationRequired: emailSettings.verificationRequired,
  },
  logLevel: authLogLevel(env.LOG_LEVEL),
});
