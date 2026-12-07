import { z } from "zod";

import { ORG_ROLES } from "#app/lib/permissions";

export const InviteFormSchema = z.object({
  email: z.string().trim().min(1, "Enter an email address").pipe(z.email("Enter a valid email address")),
  role: z.enum(ORG_ROLES),
});
