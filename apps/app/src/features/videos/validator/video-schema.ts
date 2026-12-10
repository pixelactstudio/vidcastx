import { z } from "zod";

export const VideoDetailsSchema = z.object({
  title: z.string().trim().min(1, "Enter a title").max(200, "Use at most 200 characters"),
  description: z.string().max(5000, "Use at most 5000 characters"),
  visibility: z.enum(["private", "public"]),
  externalId: z.string().trim().max(128, "Use at most 128 characters"),
  passthrough: z.string().max(1000, "Use at most 1000 characters"),
});
export type VideoDetailsValues = z.infer<typeof VideoDetailsSchema>;
