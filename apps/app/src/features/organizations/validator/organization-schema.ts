import { z } from "zod";

export const CreateOrganizationSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(60, "Use at most 60 characters"),
  /** Empty: one is made from the name. */
  slug: z
    .string()
    .trim()
    .max(48, "Use at most 48 characters")
    .regex(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/, "Use lowercase letters, digits and dashes"),
});
export type CreateOrganizationValues = z.infer<typeof CreateOrganizationSchema>;

/** A child organization's name (MKT-21); the slug is made from it. */
export const ChildOrganizationSchema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(100, "Use at most 100 characters."),
});
export type ChildOrganizationValues = z.infer<typeof ChildOrganizationSchema>;
