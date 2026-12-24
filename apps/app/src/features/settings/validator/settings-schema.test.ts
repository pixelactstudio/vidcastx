import { describe, expect, it } from "vitest";

import { ChangePasswordSchema, OrganizationSchema } from "./settings-schema";

describe("ChangePasswordSchema", () => {
  const valid = {
    currentPassword: "old-password",
    newPassword: "new-password",
    confirmPassword: "new-password",
    revokeOtherSessions: true,
  };

  it("takes matching passwords", () => {
    expect(ChangePasswordSchema.safeParse(valid).success).toBe(true);
  });

  it("refuses a confirmation that does not match, on the confirmation", () => {
    const result = ChangePasswordSchema.safeParse({ ...valid, confirmPassword: "other" });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: ["confirmPassword"], message: "The passwords do not match." }),
    ]);
  });

  it("takes a passphrase of up to 128 characters", () => {
    const passphrase = "x".repeat(128);
    expect(
      ChangePasswordSchema.safeParse({ ...valid, newPassword: passphrase, confirmPassword: passphrase }).success,
    ).toBe(true);
    const long = "x".repeat(129);
    expect(ChangePasswordSchema.safeParse({ ...valid, newPassword: long, confirmPassword: long }).success).toBe(false);
  });

  it("refuses a short new password", () => {
    const result = ChangePasswordSchema.safeParse({ ...valid, newPassword: "short", confirmPassword: "short" });
    expect(result.error?.issues[0]?.message).toBe("Use at least 8 characters.");
  });
});

describe("OrganizationSchema", () => {
  it("takes a lowercase slug with dashes", () => {
    expect(OrganizationSchema.safeParse({ name: "Acme", slug: "acme-video-2" }).success).toBe(true);
  });

  it.each(["Acme", "acme_video", "-acme", "acme-", "a--b"])("refuses the slug %s", (slug) => {
    expect(OrganizationSchema.safeParse({ name: "Acme", slug }).success).toBe(false);
  });
});
