import { describe, expect, it } from "vitest";

import { needsSecondFactor, signedInAfterSignUp, toAuthResult } from "./auth-result";

describe("toAuthResult", () => {
  it("is ok when there is no error", () => {
    expect(toAuthResult(null, "x")).toEqual({ ok: true });
    expect(toAuthResult(undefined, "x")).toEqual({ ok: true });
  });

  it("uses the message from the server", () => {
    expect(toAuthResult({ message: "Invalid email or password", code: "INVALID_EMAIL_OR_PASSWORD" }, "x")).toEqual({
      ok: false,
      message: "Invalid email or password",
      code: "INVALID_EMAIL_OR_PASSWORD",
      emailNotVerified: false,
    });
  });

  it("flags an unverified email", () => {
    expect(toAuthResult({ message: "Email not verified", code: "EMAIL_NOT_VERIFIED" }, "x")).toMatchObject({
      ok: false,
      emailNotVerified: true,
    });
  });

  it("falls back for errors without a message", () => {
    expect(toAuthResult({ status: 500 }, "Could not sign in")).toEqual({
      ok: false,
      message: "Could not sign in",
      code: null,
      emailNotVerified: false,
    });
  });
});

describe("signedInAfterSignUp", () => {
  it("is true when sign-up came back with a session token", () => {
    expect(signedInAfterSignUp({ token: "abc" })).toBe(true);
  });

  it("is false when the server withheld the session (email verification is required)", () => {
    expect(signedInAfterSignUp({ token: null })).toBe(false);
    expect(signedInAfterSignUp(null)).toBe(false);
    expect(signedInAfterSignUp(undefined)).toBe(false);
  });
});

describe("needsSecondFactor (DATA-09)", () => {
  it("spots the two-factor redirect of a sign-in", () => {
    expect(needsSecondFactor({ twoFactorRedirect: true, twoFactorMethods: ["totp"] })).toBe(true);
    expect(needsSecondFactor({ token: "abc", user: {} })).toBe(false);
    expect(needsSecondFactor(null)).toBe(false);
  });
});
