import type { ConfigCheckSettings } from "@server/lib/config-check";
import { checkConfig, reportConfigCheck } from "@server/lib/config-check";
import { describe, expect, it, vi } from "vitest";

const good: ConfigCheckSettings = {
  NODE_ENV: "production",
  API_PUBLIC_URL: "https://video.example.com",
  APP_URL: "https://video.example.com",
  BETTER_AUTH_URL: "https://video.example.com",
  TRUSTED_ORIGINS: ["https://video.example.com"],
  SMTP_HOST: "smtp.example.com",
  EMAIL_VERIFICATION_REQUIRED: true,
  TRUST_PROXY: true,
  TRUSTED_PROXIES: undefined,
  LIVE_ENABLED: false,
  LIVE_READ_SECRET: undefined,
};

describe("checkConfig (CFGP-19)", () => {
  it("accepts a consistent install", () => {
    expect(checkConfig(good)).toEqual({ errors: [], warnings: [] });
  });

  it("refuses an APP_URL that is not a trusted origin", () => {
    const { errors } = checkConfig({ ...good, TRUSTED_ORIGINS: ["https://other.example.com"] });
    expect(errors).toEqual([expect.stringContaining("APP_URL (https://video.example.com) is not in TRUSTED_ORIGINS")]);
  });

  it("refuses password sign-in off without an OAuth provider (CFGP-12)", () => {
    const { errors } = checkConfig({ ...good, PASSWORD_SIGN_IN_ENABLED: false });
    expect(errors).toEqual([expect.stringContaining("PASSWORD_SIGN_IN_ENABLED=false without an OAuth provider")]);
    const withGithub = checkConfig({
      ...good,
      PASSWORD_SIGN_IN_ENABLED: false,
      GITHUB_CLIENT_ID: "id",
      GITHUB_CLIENT_SECRET: "secret",
    });
    expect(withGithub.errors).toEqual([]);
    expect(checkConfig({ ...good, PASSWORD_SIGN_IN_ENABLED: false, GOOGLE_CLIENT_ID: "id" }).errors).toHaveLength(1);
  });

  it("refuses required verification without a way to send email", () => {
    const { errors } = checkConfig({ ...good, SMTP_HOST: undefined });
    expect(errors).toEqual([expect.stringContaining("EMAIL_VERIFICATION_REQUIRED=true without SMTP_HOST")]);
  });

  it("warns about split hosts, a differing BETTER_AUTH_URL, http in production and live without a read secret", () => {
    const { errors, warnings } = checkConfig({
      ...good,
      API_PUBLIC_URL: "http://api.example.com",
      BETTER_AUTH_URL: "https://auth.example.com",
      TRUSTED_PROXIES: "172.16.0.0/12",
      LIVE_ENABLED: true,
    });

    expect(errors).toEqual([]);
    expect(warnings).toEqual([
      expect.stringContaining("different host names"),
      expect.stringContaining("BETTER_AUTH_URL and API_PUBLIC_URL differ"),
      expect.stringContaining("API_PUBLIC_URL uses http://"),
      expect.stringContaining("TRUSTED_PROXIES wins"),
      expect.stringContaining("LIVE_READ_SECRET"),
    ]);
  });

  it("allows plain http on localhost and outside production", () => {
    const local = { ...good, API_PUBLIC_URL: "http://localhost:4001", APP_URL: "http://localhost:4000" };
    expect(
      checkConfig({ ...local, BETTER_AUTH_URL: "http://localhost:4001", TRUSTED_ORIGINS: ["http://localhost:4000"] })
        .warnings,
    ).toEqual([]);
  });

  it("falls back to the first trusted origin when APP_URL is unset", () => {
    expect(checkConfig({ ...good, APP_URL: undefined }).errors).toEqual([]);
  });

  it("logs the outcome and says whether the API may start", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(reportConfigCheck({ errors: [], warnings: ["w"] })).toBe(true);
    expect(reportConfigCheck({ errors: ["e"], warnings: [] })).toBe(false);
    expect(warn).toHaveBeenCalledWith("[config] w");
    expect(error).toHaveBeenCalledWith("[config] e");
    warn.mockRestore();
    error.mockRestore();
  });
});
