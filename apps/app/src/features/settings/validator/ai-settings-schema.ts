import { z } from "zod";

/** A JSON object typed into a text box, or nothing. */
function isJsonObjectText(value: string): boolean {
  if (value.trim() === "") return true;
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
}

export const AiLimitsSchema = z.object({
  /** Whole minutes, or "" for the server's limit. */
  monthlyMinutesLimit: z
    .string()
    .trim()
    .refine((value) => value === "" || /^\d+$/.test(value), "Enter a whole number of minutes, or leave it empty."),
  /** Dollars with up to two decimals, or "" for the server's limit. */
  monthlyCostLimitUsd: z
    .string()
    .trim()
    .refine((value) => value === "" || /^\d+(\.\d{1,2})?$/.test(value), "Enter an amount such as 25 or 12.50."),
});
export type AiLimitsValues = z.infer<typeof AiLimitsSchema>;

export const AiOutputsSchema = z.object({
  tagsEnabled: z.boolean(),
  instructions: z.string().max(2000, "Use at most 2,000 characters."),
  keywords: z
    .array(z.string().max(60, "Keep each keyword to 60 characters or fewer"))
    .max(100, "Use at most 100 keywords."),
});
export type AiOutputsValues = z.infer<typeof AiOutputsSchema>;

export const AiExtractionSchema = z
  .object({
    /** Off: nothing is extracted, whatever the prompt holds. */
    extract: z.boolean(),
    extractionPrompt: z.string().max(4000, "Use at most 4,000 characters."),
    extractionSchema: z
      .string()
      .max(20_000, "Use at most 20,000 characters.")
      .refine(isJsonObjectText, "Enter a JSON Schema object, or leave it empty."),
  })
  .refine((values) => !values.extract || values.extractionPrompt.trim() !== "", {
    path: ["extractionPrompt"],
    message: "Say what to extract.",
  });
export type AiExtractionValues = z.infer<typeof AiExtractionSchema>;
