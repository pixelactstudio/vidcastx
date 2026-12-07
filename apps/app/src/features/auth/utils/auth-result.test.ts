import { describe, expect, it } from "vitest";

import { toAuthResult } from "./auth-result";

describe("toAuthResult", () => {
  it("is ok when there is no error", () => {
    expect(toAuthResult(null, "x")).toEqual({ ok: true });
    expect(toAuthResult(undefined, "x")).toEqual({ ok: true });
  });

  it("uses the message from the server", () => {
    expect(toAuthResult({ message: "Invalid email or password", code: "INVALID_EMAIL_OR_PASSWORD" }, "x")).toEqual({
      ok: false,
      message: "Invalid email or password",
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
      emailNotVerified: false,
    });
  });
});
