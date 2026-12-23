import { z } from "zod";

export const ProfileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100, "Use at most 100 characters."),
});
export type ProfileValues = z.infer<typeof ProfileSchema>;

export const ChangeEmailSchema = z.object({
  newEmail: z.string().trim().min(1, "Enter an email address.").pipe(z.email("Enter a valid email address.")),
});

export const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z.string().min(8, "Use at least 8 characters.").max(128, "Use at most 128 characters."),
    confirmPassword: z.string(),
    revokeOtherSessions: z.boolean(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: "The passwords do not match.",
    path: ["confirmPassword"],
  });
export type ChangePasswordValues = z.infer<typeof ChangePasswordSchema>;

/** Lowercase letters, digits and single dashes, not at either end. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const OrganizationSchema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(100, "Use at most 100 characters."),
  slug: z
    .string()
    .trim()
    .min(2, "Use at least 2 characters.")
    .max(48, "Use at most 48 characters.")
    .regex(SLUG_PATTERN, "Use lowercase letters, digits and dashes."),
});
export type OrganizationValues = z.infer<typeof OrganizationSchema>;

/** The social sign-in providers the app has buttons for. */
export type SocialProviderId = "google" | "github" | "discord";

/** The account password, when the account has one; empty for accounts that sign in with a provider only. */
export const TwoFactorPasswordSchema = z.object({ password: z.string() });

/** A six-digit code from the authenticator app. */
export const TotpCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from your app."),
});

/** An email domain to add to the organization (CFGP-12). */
export const OrganizationDomainSchema = z.object({
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
      "Enter a domain such as example.com.",
    ),
  autoJoinRole: z.enum(["member", "viewer"]),
});
export type OrganizationDomainValues = z.infer<typeof OrganizationDomainSchema>;
