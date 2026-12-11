import { describe, expect, it } from "vitest";

import { DEFAULT_AUTH_CONFIG, parseAuthConfig } from "./auth-config";

describe("parseAuthConfig", () => {
  it("reads the sign-up mode, the captcha and the email delivery", () => {
    expect(
      parseAuthConfig({
        providers: ["github", "gitlab"],
        signUp: "invite-only",
        captcha: { provider: "turnstile", siteKey: "0x4AAA" },
        emailDelivery: "log",
        password: false,
        signUpDomains: ["example.com"],
      }),
    ).toEqual({
      providers: ["github"],
      signUp: "invite-only",
      captcha: { provider: "turnstile", siteKey: "0x4AAA" },
      emailDelivery: "log",
      password: false,
      signUpDomains: ["example.com"],
    });
  });

  it("falls back field by field for an older API", () => {
    expect(parseAuthConfig({ providers: ["github"] })).toEqual({ ...DEFAULT_AUTH_CONFIG, providers: ["github"] });
    expect(parseAuthConfig({ signUp: "closed", captcha: { provider: "recaptcha" } })).toEqual(DEFAULT_AUTH_CONFIG);
  });

  it("uses the defaults for a malformed body", () => {
    expect(parseAuthConfig(null)).toEqual(DEFAULT_AUTH_CONFIG);
  });
});
