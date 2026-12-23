import { z } from "zod";

const MAX_KEY_POINTS = 50;

/** What a person can write as a summary; the limits are the API's. */
export const SummarySchema = z.object({
  short: z.string().trim().max(500, "Use at most 500 characters"),
  text: z.string().trim().min(1, "Write the summary").max(20_000, "Use at most 20000 characters"),
  /** One per line. */
  keyPoints: z
    .string()
    .refine((value) => value.split("\n").filter((line) => line.trim() !== "").length <= MAX_KEY_POINTS, {
      message: `Use at most ${String(MAX_KEY_POINTS)} key points`,
    })
    .refine((value) => value.split("\n").every((line) => line.trim().length <= 500), {
      message: "Keep each key point to 500 characters",
    }),
});
