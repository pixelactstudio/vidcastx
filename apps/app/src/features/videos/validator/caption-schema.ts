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
export function captionUploadBody(values: CaptionUploadValues, text: string, fileName = "captions.vtt") {
  const language = values.language.trim();
  const label = values.label.trim();
  const file = fileName.toLowerCase().endsWith(".srt") ? { srt: text } : { vtt: text };
  return label === "" ? { language, ...file } : { language, label, ...file };
}

/** Most languages one translation request may ask for (the API's limit). */
export const MAX_TRANSLATION_LANGUAGES = 20;

/** `es, fr de` → `["es", "fr", "de"]`: tags split on commas or spaces, each once. */
export function parseLanguageList(value: string): string[] {
  return [...new Set(value.split(/[\s,]+/).filter(Boolean))];
}

export const CaptionTranslateSchema = z.object({
  languages: z
    .string()
    .refine((value) => parseLanguageList(value).length > 0, "Enter at least one language code")
    .refine(
      (value) => parseLanguageList(value).every((language) => LANGUAGE_TAG.test(language)),
      "Use language codes such as es or pt-BR, separated by commas",
    )
    .refine(
      (value) => parseLanguageList(value).length <= MAX_TRANSLATION_LANGUAGES,
      `Ask for at most ${String(MAX_TRANSLATION_LANGUAGES)} languages at once`,
    ),
});
export type CaptionTranslateValues = z.infer<typeof CaptionTranslateSchema>;
