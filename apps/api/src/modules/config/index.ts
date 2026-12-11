import type { SignUpMode } from "@vidcastx/auth";
import { Elysia, t } from "elysia";

import { SIGN_UP_MODES, socialProviders } from "@vidcastx/auth";

import { captchaSettings } from "../../auth/captcha";
import { emailSettings } from "../../email/mailer";
import { env } from "../../env";

type ProviderCredentials = Parameters<typeof socialProviders>[0];

const PROVIDER_IDS = ["google", "github", "discord"] as const;

const ProvidersResponse = t.Object({
  providers: t.Array(t.UnionEnum(PROVIDER_IDS)),
  signUp: t.UnionEnum(SIGN_UP_MODES),
  /** The captcha widget the sign-in, sign-up and reset pages show, or null when none is configured. */
  captcha: t.Nullable(t.Object({ provider: t.UnionEnum(["turnstile", "hcaptcha"]), siteKey: t.String() })),
  /** `log`: no SMTP server, so emails (invitations, resets) reach nobody and the app shows their links. */
  emailDelivery: t.UnionEnum(["smtp", "log"]),
  /** Email and password sign-in and sign-up; false leaves only the providers. */
  password: t.Boolean(),
  /** Domains new accounts may use without an invitation; empty: any. */
  signUpDomains: t.Array(t.String()),
});

/** What the sign-in pages and the members page need to know about this server. */
export interface AuthPageSettings {
  signUp: SignUpMode;
  captcha: { provider: "turnstile" | "hcaptcha"; siteKey: string } | null;
  emailDelivery: "smtp" | "log";
  password: boolean;
  signUpDomains: string[];
}

const envCredentials: ProviderCredentials = {
  githubClientId: env.GITHUB_CLIENT_ID,
  githubClientSecret: env.GITHUB_CLIENT_SECRET,
  discordClientId: env.DISCORD_CLIENT_ID,
  discordClientSecret: env.DISCORD_CLIENT_SECRET,
  googleClientId: env.GOOGLE_CLIENT_ID,
  googleClientSecret: env.GOOGLE_CLIENT_SECRET,
};

const envSettings: AuthPageSettings = {
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped (OpenAPI export)
  signUp: env.SIGN_UP_MODE ?? "open",
  captcha: captchaSettings ? { provider: captchaSettings.provider, siteKey: captchaSettings.siteKey } : null,
  // "smtp": email is delivered (any provider); "log": it is only logged.
  emailDelivery: emailSettings.transport.provider === "log" ? "log" : "smtp",
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped (OpenAPI export)
  password: env.PASSWORD_SIGN_IN_ENABLED ?? true,
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped (OpenAPI export)
  signUpDomains: env.SIGN_UP_ALLOWED_DOMAINS ?? [],
};

/**
 * `GET /api/auth-providers`: which social sign-in providers this server has
 * credentials for, whether sign-up is open, the captcha to show and whether
 * email is delivered, so the web app only offers what can work. Public (it
 * runs before sign-in) and hidden from the OpenAPI document, like the health
 * probes: it is a deployment detail, not part of the developer API.
 */
export function createAuthProvidersController(
  credentials: ProviderCredentials = envCredentials,
  settings: AuthPageSettings = envSettings,
) {
  return new Elysia({ name: "auth-providers-controller" }).get(
    "/api/auth-providers",
    function authProviders() {
      const enabled = socialProviders(credentials);
      const providers = PROVIDER_IDS.filter((id) => enabled[id] !== undefined);
      return { providers, ...settings };
    },
    { detail: { hide: true }, response: { 200: ProvidersResponse } },
  );
}

export const authProvidersController = createAuthProvidersController();
