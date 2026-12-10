import { initAuth } from "@vidcastx/auth";
import { createMailer, resolveEmailSettings } from "@vidcastx/auth/email";

import { env } from "../env";
import { invalidatePlayable } from "../modules/v1/playback/cache";
import { organizationPlaybackIds } from "../modules/v1/playback/live-organization";
import { captchaSettings } from "./captcha";
import { AUTH_CLIENT_IP_HEADER } from "./client-ip";

export const emailSettings = resolveEmailSettings(env);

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
  clientIpHeader: AUTH_CLIENT_IP_HEADER,
  signUpMode: env.SIGN_UP_MODE,
  captcha: captchaSettings ?? undefined,
  passwordBreachCheck: env.PASSWORD_BREACH_CHECK,
  // Its videos and live streams stop playing at once, not when a cached lookup expires.
  onOrganizationDeleted: async (organizationId) => {
    const playbackIds = await organizationPlaybackIds(organizationId);
    await Promise.all(playbackIds.map(async (playbackId) => invalidatePlayable(playbackId)));
  },
  githubClientId: env.GITHUB_CLIENT_ID,
  githubClientSecret: env.GITHUB_CLIENT_SECRET,
  discordClientId: env.DISCORD_CLIENT_ID,
  discordClientSecret: env.DISCORD_CLIENT_SECRET,
  googleClientId: env.GOOGLE_CLIENT_ID,
  googleClientSecret: env.GOOGLE_CLIENT_SECRET,
  email: {
    mailer: createMailer({
      smtp: emailSettings.smtp,
      from: emailSettings.from,
      // Log mode prints the one-time links, so only while developing locally.
      logMessageBodies: env.NODE_ENV === "development",
    }),
    appUrl: appOrigin.replace(/\/+$/, ""),
    verificationRequired: emailSettings.verificationRequired,
  },
});
