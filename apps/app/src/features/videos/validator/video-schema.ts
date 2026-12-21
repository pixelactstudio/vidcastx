import { z } from "zod";

import { parseMetadataText, parseTagsText } from "#app/features/videos/utils/labels";

/** What the Details card edits: how the video reads on its pages. */
export const VideoDetailsSchema = z.object({
  title: z.string().trim().min(1, "Enter a title").max(200, "Use at most 200 characters"),
  description: z.string().max(5000, "Use at most 5000 characters"),
  tags: z.string().superRefine((value, context) => {
    const parsed = parseTagsText(value);
    if (!parsed.ok) context.addIssue({ code: "custom", message: parsed.error });
  }),
});

/** What the publishing card edits: who may watch, from when, and the caller's own data. */
export const VideoPublishingSchema = z.object({
  visibility: z.enum(["private", "public"]),
  externalId: z.string().trim().max(128, "Use at most 128 characters"),
  passthrough: z.string().max(1000, "Use at most 1000 characters"),
  metadata: z.string().superRefine((value, context) => {
    const parsed = parseMetadataText(value);
    if (!parsed.ok) context.addIssue({ code: "custom", message: parsed.error });
  }),
  audioDescription: z.enum(["", "included", "not_needed"]),
  scheduledAt: z.string().refine((value) => value === "" || !Number.isNaN(new Date(value).getTime()), {
    message: "Enter a date and time",
  }),
});

export type VideoDetailsValues = z.infer<typeof VideoDetailsSchema> & z.infer<typeof VideoPublishingSchema>;
