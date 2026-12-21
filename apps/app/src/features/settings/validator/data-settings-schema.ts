import { z } from "zod";

/** Days typed into a text box: "" keeps videos until someone deletes them. */
export const VideoRetentionSchema = z.object({
  videoRetentionDays: z
    .string()
    .trim()
    .refine((value) => value === "" || /^\d+$/.test(value), "Enter a whole number, or leave it empty")
    .refine((value) => value === "" || (Number(value) >= 1 && Number(value) <= 3650), "Use 1 to 3650 days"),
});
export type VideoRetentionValues = z.infer<typeof VideoRetentionSchema>;

export const DiscoverySchema = z.object({
  query: z.string().trim().min(1, "Enter words to search for").max(200, "Use at most 200 characters"),
});
export type DiscoveryValues = z.infer<typeof DiscoverySchema>;

/** Why a legal hold is placed, kept with each video it covers. */
export const HoldReasonSchema = z.object({
  reason: z.string().trim().min(1, "Say why, such as a case number").max(500, "Use at most 500 characters"),
});
export type HoldReasonValues = z.infer<typeof HoldReasonSchema>;
