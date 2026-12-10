import type { CaptchaConfig } from "./auth-config";

/** The scripts that draw each provider's challenge; `render=explicit` lets the widget place it. */
export const CAPTCHA_SCRIPTS: Record<CaptchaConfig["provider"], string> = {
  turnstile: "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit",
  hcaptcha: "https://js.hcaptcha.com/1/api.js?render=explicit",
};

/** Shown when the form is sent before the captcha is answered. */
export const CAPTCHA_MISSING = "Complete the anti-bot check first.";

/** The header the API's captcha check reads the answer from. */
export const CAPTCHA_HEADER = "x-captcha-response";

/** Fetch options that carry the captcha answer, or none when the server has no captcha. */
export function captchaFetchOptions(token: string | null): { headers: Record<string, string> } | undefined {
  return token ? { headers: { [CAPTCHA_HEADER]: token } } : undefined;
}
