import { z } from "zod";

/** Largest WebVTT file the API accepts: 1 MB. */
export const MAX_CAPTIONS_BYTES = 1_000_000;

/** Same rule as the API: `en`, `pt-BR`, `zh-Hant`. */
const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;

export const CaptionUploadSchema = z.object({
  language: z.string().trim().regex(LANGUAGE_TAG, "Use a language code such as en or pt-BR"),
  label: z.string().trim().max(100, "Use at most 100 characters"),
});
export type CaptionUploadValues = z.infer<typeof CaptionUploadSchema>;

/** The `POST /v1/videos/:id/captions` body: an empty label is left out, so the API names the language. */
export function captionUploadBody(values: CaptionUploadValues, vtt: string) {
  const language = values.language.trim();
  const label = values.label.trim();
  return label === "" ? { language, vtt } : { language, label, vtt };
}
