import { describe, expect, it } from "vitest";

import { ForgotPasswordSchema, ResetPasswordSchema } from "./auth-schema";

function firstIssue(result: { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } }) {
  return result.error?.issues[0];
}

describe("ForgotPasswordSchema", () => {
  it("accepts an email address", () => {
    expect(ForgotPasswordSchema.safeParse({ email: "ada@example.com" }).success).toBe(true);
  });

  it("rejects anything else", () => {
    expect(firstIssue(ForgotPasswordSchema.safeParse({ email: "ada" }))?.message).toBe("Enter a valid email address");
    expect(ForgotPasswordSchema.safeParse({ email: "" }).success).toBe(false);
  });
});

describe("ResetPasswordSchema", () => {
  it("accepts a matching password within the allowed length", () => {
    expect(
      ResetPasswordSchema.safeParse({ password: "a-new-password", confirmPassword: "a-new-password" }).success,
    ).toBe(true);
  });

  it("applies the same length limits as sign-up (8 to 128)", () => {
    expect(ResetPasswordSchema.safeParse({ password: "short", confirmPassword: "short" }).success).toBe(false);
    const passphrase = "x".repeat(128);
    expect(ResetPasswordSchema.safeParse({ password: passphrase, confirmPassword: passphrase }).success).toBe(true);
    const long = "x".repeat(129);
    expect(ResetPasswordSchema.safeParse({ password: long, confirmPassword: long }).success).toBe(false);
  });

  it("reports a mismatch on the confirmation field", () => {
    const issue = firstIssue(
      ResetPasswordSchema.safeParse({ password: "a-new-password", confirmPassword: "other-password" }),
    );
    expect(issue?.message).toBe("The passwords do not match");
    expect(issue?.path).toEqual(["confirmPassword"]);
  });
});
