import { resolveCaptchaSettings } from "@server/auth/captcha";
import { describe, expect, it } from "vitest";

describe("resolveCaptchaSettings", () => {
  it("is off when nothing is set", () => {
    expect(resolveCaptchaSettings({})).toBeNull();
  });

  it("takes all three variables", () => {
    expect(
      resolveCaptchaSettings({ CAPTCHA_PROVIDER: "turnstile", CAPTCHA_SITE_KEY: "site", CAPTCHA_SECRET_KEY: "secret" }),
    ).toEqual({ provider: "turnstile", siteKey: "site", secretKey: "secret" });
  });

  it("refuses a partial configuration", () => {
    expect(() => resolveCaptchaSettings({ CAPTCHA_PROVIDER: "hcaptcha", CAPTCHA_SITE_KEY: "site" })).toThrow(
      /together/,
    );
    expect(() => resolveCaptchaSettings({ CAPTCHA_SECRET_KEY: "secret" })).toThrow(/together/);
  });
});
