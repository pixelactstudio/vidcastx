import { env } from "../env";

export const CAPTCHA_PROVIDERS = ["turnstile", "hcaptcha"] as const;
export type CaptchaProvider = (typeof CAPTCHA_PROVIDERS)[number];

export interface CaptchaSettings {
  provider: CaptchaProvider;
  /** Public: the web app renders the widget with it. */
  siteKey: string;
  /** Private: the API verifies each answer with it. */
  secretKey: string;
}

interface CaptchaEnvValues {
  CAPTCHA_PROVIDER?: CaptchaProvider | undefined;
  CAPTCHA_SITE_KEY?: string | undefined;
  CAPTCHA_SECRET_KEY?: string | undefined;
}

/**
 * The captcha on sign-up, sign-in and password reset: off unless all three
 * variables are set. Setting only some is a mistake that would silently leave
 * the forms unprotected, so it stops the API at startup.
 */
export function resolveCaptchaSettings(values: CaptchaEnvValues): CaptchaSettings | null {
  const { CAPTCHA_PROVIDER: provider, CAPTCHA_SITE_KEY: siteKey, CAPTCHA_SECRET_KEY: secretKey } = values;
  if (provider === undefined && siteKey === undefined && secretKey === undefined) return null;
  if (provider === undefined || siteKey === undefined || secretKey === undefined) {
    throw new TypeError("Set CAPTCHA_PROVIDER, CAPTCHA_SITE_KEY and CAPTCHA_SECRET_KEY together, or none of them");
  }
  return { provider, siteKey, secretKey };
}

export const captchaSettings = resolveCaptchaSettings(env);
