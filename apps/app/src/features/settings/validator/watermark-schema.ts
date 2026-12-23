import { z } from "zod";

export const WATERMARK_POSITION_LABELS = {
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
  center: "Center",
} as const;

export const WatermarkPositionSchema = z.enum(["top-left", "top-right", "bottom-left", "bottom-right", "center"]);

/** The watermark form: empty text turns it off; opacity is typed as a percentage. */
export const WatermarkSchema = z.object({
  text: z.string().trim().max(100, "Use at most 100 characters."),
  position: WatermarkPositionSchema,
  opacity: z
    .string()
    .trim()
    .refine((value) => /^\d+$/.test(value), "Enter a whole number.")
    .refine((value) => Number(value) >= 10 && Number(value) <= 100, "Use 10 to 100."),
});
export type WatermarkValues = z.infer<typeof WatermarkSchema>;
