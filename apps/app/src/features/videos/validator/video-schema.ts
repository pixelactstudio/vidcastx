import { z } from "zod";

export const VideoDetailsSchema = z.object({
  title: z.string().trim().min(1, "Enter a title").max(200, "Use at most 200 characters"),
  description: z.string().max(5000, "Use at most 5000 characters"),
  visibility: z.enum(["private", "public"]),
});
export type VideoDetailsValues = z.infer<typeof VideoDetailsSchema>;
