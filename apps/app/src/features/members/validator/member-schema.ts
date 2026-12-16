import { z } from "zod";

import { ORG_ROLES } from "#app/lib/permissions";

export const InviteFormSchema = z.object({
  email: z.string().trim().min(1, "Enter an email address").pipe(z.email("Enter a valid email address")),
  role: z.enum(ORG_ROLES),
});

/** Whether a member or viewer is limited to folders, and which (MKT-16). */
export const FolderAccessSchema = z.object({
  restricted: z.boolean(),
  folderIds: z.array(z.string().startsWith("fld_")).max(200, "Choose at most 200 folders"),
});
export type FolderAccessValues = z.infer<typeof FolderAccessSchema>;
