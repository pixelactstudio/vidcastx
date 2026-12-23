import { z } from "zod";

import { AddressListSchema, DomainListSchema } from "#app/lib/list-input";

/** Optional whole number typed into a text box: "" means "use the server's default". */
function optionalWholeNumber(min: number, max: number, unit: string) {
  return z
    .string()
    .trim()
    .refine((value) => value === "" || /^\d+$/.test(value), "Enter a whole number, or leave it empty")
    .refine(
      (value) => value === "" || (Number(value) >= min && Number(value) <= max),
      `Use ${String(min)} to ${String(max)} ${unit}`,
    );
}

/** BCP 47 tags as the API accepts them (`es`, `pt-BR`). */
const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;

export const VideoDefaultsSchema = z.object({
  defaultVisibility: z.enum(["private", "public"]),
  defaultFolderId: z.string().nullable(),
  /** Members' videos need an owner's or admin's approval before they go public. */
  requireReview: z.boolean(),
});
export type VideoDefaultsValues = z.infer<typeof VideoDefaultsSchema>;

export const MediaDefaultsSchema = z.object({
  defaultMp4Support: z.enum(["none", "capped-1080p", "audio-only"]),
  /** "" is the transcoder's own `TRANSCODE_MAX_HEIGHT`. */
  maxResolution: z.enum(["", "720", "1080", "1440", "2160"]),
  encodingPreset: z.enum(["economy", "standard", "high"]),
  hevcEnabled: z.boolean(),
  av1Enabled: z.boolean(),
  hlsEncryption: z.boolean(),
});
export type MediaDefaultsValues = z.infer<typeof MediaDefaultsSchema>;

export const AiDefaultsSchema = z.object({
  aiEnabled: z.boolean(),
  aiCaptions: z.boolean(),
  aiChapters: z.boolean(),
  aiSummary: z.boolean(),
  aiTranslation: z.boolean(),
  /** Off: translate into the server's `AI_CAPTION_LANGUAGES`. */
  ownLanguages: z.boolean(),
  /** Comma-separated tags, read only with `ownLanguages` on. */
  captionLanguages: z
    .string()
    .refine(
      (value) =>
        value
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .every((tag) => LANGUAGE_TAG.test(tag)),
      "Use language tags such as es, fr or pt-BR, separated by commas",
    )
    .refine((value) => value.split(",").filter((tag) => tag.trim()).length <= 20, "Use at most 20 languages"),
});
export type AiDefaultsValues = z.infer<typeof AiDefaultsSchema>;

export const RetentionDefaultsSchema = z.object({
  trashRetentionDays: optionalWholeNumber(1, 365, "days"),
  /** "0" keeps source files for good. */
  sourceRetentionDays: optionalWholeNumber(0, 36_500, "days"),
  playbackTokenTtlMinutes: optionalWholeNumber(1, 7 * 24 * 60, "minutes"),
});
export type RetentionDefaultsValues = z.infer<typeof RetentionDefaultsSchema>;

export const LiveDefaultsSchema = z.object({
  liveLatency: z.enum(["standard", "low"]),
  liveDvrWindowMinutes: z.number().int("Use whole minutes").min(0, "Use 0 or more"),
  liveRecordingEnabled: z.boolean(),
  liveCaptionsEnabled: z.boolean(),
  liveReconnectWindowSeconds: z.number().int("Use whole seconds").min(0, "Use 0 or more").max(1800, "Use at most 1800"),
  /** `stream`: a recording takes its stream's visibility. */
  liveRecordingVisibility: z.enum(["stream", "private", "public"]),
});
export type LiveDefaultsValues = z.infer<typeof LiveDefaultsSchema>;

const OptionalColor = z
  .string()
  .trim()
  .refine((value) => value === "" || /^#[0-9A-Fa-f]{6}$/.test(value), "Use a colour such as #3b82f6");

export const BrandingSchema = z.object({
  brandName: z.string().trim().max(100, "Use at most 100 characters"),
  brandAccentColor: OptionalColor,
  brandPlayerColor: OptionalColor,
  brandLogoUrl: z
    .string()
    .trim()
    .max(2048, "Use at most 2048 characters")
    .refine((value) => value === "" || /^https:\/\/\S+$/.test(value), "Use an https:// URL"),
});
export type BrandingValues = z.infer<typeof BrandingSchema>;

export const ViewerPagesSchema = z.object({
  watchPageEnabled: z.boolean(),
  showViewCount: z.boolean(),
  embedEnabled: z.boolean(),
  /** One host name per line; empty: any site. */
  embedDomains: DomainListSchema,
});
export type ViewerPagesValues = z.infer<typeof ViewerPagesSchema>;

export const PlaybackRestrictionsSchema = z.object({
  /** One address or range per line; empty: every network. */
  ipAllowList: AddressListSchema,
  ipDenyList: AddressListSchema,
});
export type PlaybackRestrictionsValues = z.infer<typeof PlaybackRestrictionsSchema>;
