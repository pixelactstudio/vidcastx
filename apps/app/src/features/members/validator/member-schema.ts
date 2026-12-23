import { z } from "zod";

import { ORG_ROLES } from "#app/lib/permissions";

/** Only members and viewers can be limited to folders; owners and admins see everything. */
export function isLimitableRole(role: (typeof ORG_ROLES)[number]): boolean {
  return role === "member" || role === "viewer";
}

export const InviteFormSchema = z
  .object({
    email: z.string().trim().min(1, "Enter an email address").pipe(z.email("Enter a valid email address")),
    role: z.enum(ORG_ROLES),
    limited: z.boolean(),
    folderIds: z.array(z.string().startsWith("fld_")).max(200, "Choose at most 200 folders"),
  })
  .refine((values) => !values.limited || !isLimitableRole(values.role) || values.folderIds.length > 0, {
    path: ["folderIds"],
    message: "Choose at least one folder",
  });

/** Whether a member or viewer is limited to folders, and which (MKT-16). */
export const FolderAccessSchema = z.object({
  restricted: z.boolean(),
  folderIds: z.array(z.string().startsWith("fld_")).max(200, "Choose at most 200 folders"),
});
export type FolderAccessValues = z.infer<typeof FolderAccessSchema>;
