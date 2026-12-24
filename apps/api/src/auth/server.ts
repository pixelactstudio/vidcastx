import { initAuth, normalizeDomains } from "@vidcastx/auth";

import { emailSettings } from "../email/mailer";
import { queuedMailSender } from "../email/sender";
import { env } from "../env";
import { authLogLevel } from "../lib/request-logger";
import { refreshOrganizationPlayback } from "../modules/v1/playback/organization-offline";
import { notifyMemberJoined } from "../notifications/notify";
import { webAppOrigin } from "./app-origin";
import { captchaSettings } from "./captcha";
import { AUTH_CLIENT_COUNTRY_HEADER, AUTH_CLIENT_IP_HEADER } from "./client-ip";

/** Where invitation, verification and reset links lead: `APP_URL`, else the first trusted origin. */
const appOrigin = webAppOrigin(env);

/**
 * The concrete Better Auth server instance for the API. All env-dependent
 * config is read here and passed into the framework-agnostic factory so the
 * `@vidcastx/auth` package itself stays env-free.
 */
export const auth = initAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: env.TRUSTED_ORIGINS,
  clientIpHeader: AUTH_CLIENT_IP_HEADER,
  clientCountryHeader: AUTH_CLIENT_COUNTRY_HEADER,
  signUpMode: env.SIGN_UP_MODE,
  signInPolicy: {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped (OpenAPI export)
    passwordEnabled: env.PASSWORD_SIGN_IN_ENABLED ?? true,
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped (OpenAPI export)
    allowedDomains: normalizeDomains(env.SIGN_UP_ALLOWED_DOMAINS ?? []),
  },
  captcha: captchaSettings ?? undefined,
  passwordBreachCheck: env.PASSWORD_BREACH_CHECK,
  sessionMaxAgeSeconds: env.SESSION_MAX_AGE_DAYS * 24 * 60 * 60,
  sessionUpdateAgeSeconds: env.SESSION_UPDATE_AGE_HOURS * 60 * 60,
  // Its videos and live streams stop playing at once, not when a cached lookup expires.
  onOrganizationDeleted: refreshOrganizationPlayback,
  // Owners and admins hear who joined, if they asked to (CFGO-11).
  onMemberJoined: async ({ organizationId, userId }) => notifyMemberJoined(organizationId, userId),
  githubClientId: env.GITHUB_CLIENT_ID,
  githubClientSecret: env.GITHUB_CLIENT_SECRET,
  discordClientId: env.DISCORD_CLIENT_ID,
  discordClientSecret: env.DISCORD_CLIENT_SECRET,
  googleClientId: env.GOOGLE_CLIENT_ID,
  googleClientSecret: env.GOOGLE_CLIENT_SECRET,
  email: {
    // Emails are queued; the email worker delivers them with retries.
    mailer: queuedMailSender(),
    branding: emailSettings.branding,
    appUrl: appOrigin,
    verificationRequired: emailSettings.verificationRequired,
  },
  logLevel: authLogLevel(env.LOG_LEVEL),
});
