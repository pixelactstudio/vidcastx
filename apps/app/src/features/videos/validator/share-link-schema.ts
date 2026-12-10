import { z } from "zod";

/** A new signed share link: an optional label to tell links apart, and how long it plays. */
export const ShareLinkFormSchema = z.object({
  label: z.string().trim().max(100, "Use at most 100 characters"),
  ttlSeconds: z.number().int().positive(),
});

export type ShareLinkForm = z.infer<typeof ShareLinkFormSchema>;
