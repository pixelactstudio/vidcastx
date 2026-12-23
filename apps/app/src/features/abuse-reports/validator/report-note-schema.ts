import { z } from "zod";

/** The note an owner or admin keeps with a decision; the API takes 2,000 characters. */
export const ReportNoteSchema = z.object({
  note: z.string().max(2000, "Keep the note under 2,000 characters."),
});
