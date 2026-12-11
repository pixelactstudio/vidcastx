import { z } from "zod";

import type { SocialProvider } from "./social-providers";
import { parseSocialProviders } from "./social-providers";

const AuthConfigBodySchema = z.object({
  signUp: z.enum(["open", "invite-only"]).catch("open"),
  captcha: z
    .object({ provider: z.enum(["turnstile", "hcaptcha"]), siteKey: z.string().min(1) })
    .nullable()
    .catch(null),
  emailDelivery: z.enum(["smtp", "log"]).catch("smtp"),
  /** Email and password sign-in; off once an operator relies on OAuth only (CFGP-12). */
  password: z.boolean().catch(true),
  /** The email domains new accounts may use; empty: any (CFGP-12). */
  signUpDomains: z.array(z.string()).catch([]),
});

/** What the API says about sign-in providers, sign-up, the captcha and email delivery on this server. */
export interface AuthConfig extends z.infer<typeof AuthConfigBodySchema> {
  providers: SocialProvider[];
}
export type SignUpMode = AuthConfig["signUp"];
export type CaptchaConfig = NonNullable<AuthConfig["captcha"]>;

/**
 * The defaults when the API cannot be asked: no social provider (a button that cannot succeed is worse
 * than none), open sign-up, no captcha widget (the API still enforces both) and email assumed delivered.
 */
export const DEFAULT_AUTH_CONFIG: AuthConfig = {
  providers: [],
  signUp: "open",
  captcha: null,
  emailDelivery: "smtp",
  password: true,
  signUpDomains: [],
};

/** The API's `/api/auth-providers` answer; an unknown or missing field takes its default. */
export function parseAuthConfig(body: unknown): AuthConfig {
  const parsed = AuthConfigBodySchema.safeParse(body);
  const settings = parsed.success ? parsed.data : DEFAULT_AUTH_CONFIG;
  return { providers: parseSocialProviders(body), ...settings };
}
