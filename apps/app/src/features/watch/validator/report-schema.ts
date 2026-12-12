import { z } from "zod";

import { ABUSE_REASONS } from "#app/lib/abuse-reasons";

export const ReportSchema = z.object({
  reason: z.enum(ABUSE_REASONS),
  details: z.string().max(2000, "Use at most 2000 characters"),
  email: z.union([z.literal(""), z.email("Enter a valid email address").max(254)]),
});
export type ReportValues = z.infer<typeof ReportSchema>;

/** The report's body: empty optional fields are left out. */
export function reportBody(values: ReportValues) {
  const details = values.details.trim();
  const email = values.email.trim();
  return {
    reason: values.reason,
    ...(details === "" ? {} : { details }),
    ...(email === "" ? {} : { email }),
  };
}
