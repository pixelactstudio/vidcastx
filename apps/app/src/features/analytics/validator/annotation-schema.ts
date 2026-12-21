import { z } from "zod";

export const AnnotationSchema = z.object({
  /** `YYYY-MM-DD`, as a date input gives it. */
  day: z.iso.date("Choose a day"),
  label: z.string().trim().min(1, "Say what happened").max(80, "Use at most 80 characters"),
});
