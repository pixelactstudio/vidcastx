import { z } from "zod";

const webUrl = z
  .string()
  .trim()
  .min(1, "Fill this in.")
  .refine(
    (value) => /^https?:\/\//i.test(value) && URL.canParse(value),
    "Enter an address that starts with http:// or https://.",
  );

/** The values a platform's developer key or tool registration gives (MKT-26). */
export const LtiPlatformSchema = z.object({
  name: z.string().trim().min(1, "Give the platform a name.").max(100, "Use at most 100 characters."),
  issuer: webUrl.max(500, "Use at most 500 characters."),
  clientId: z.string().trim().min(1, "Enter the client ID.").max(255, "Use at most 255 characters."),
  deploymentId: z.string().trim().max(255, "Use at most 255 characters."),
  authLoginUrl: webUrl,
  jwksUrl: webUrl,
});
export type LtiPlatformValues = z.infer<typeof LtiPlatformSchema>;
