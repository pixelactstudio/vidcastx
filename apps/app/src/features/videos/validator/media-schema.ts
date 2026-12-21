import { z } from "zod";

import { parseClock } from "#app/lib/clock";

/** Same rule as the API: `en`, `pt-BR`, `zh-Hant`. */
const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;

/** The shortest clip the API makes, in seconds. */
export const MIN_CLIP_SECONDS = 1;

/** `""` follows the organization's default (downloads) or the transcoder's (resolution). */
export const MediaSettingsSchema = z.object({
  mp4Support: z.enum(["", "none", "capped-1080p", "audio-only"]),
  maxResolution: z.enum(["", "720", "1080", "1440", "2160"]),
  encodingPreset: z.enum(["", "economy", "standard", "high"]),
});
export type MediaSettingsValues = z.infer<typeof MediaSettingsSchema>;

/** Seconds into the video to take the poster at, as `0:14` or seconds; `""` is automatic. */
export const PosterTimeSchema = z.object({
  posterTime: z
    .string()
    .trim()
    .refine((value) => value === "" || parseClock(value) !== null, "Enter a time, such as 0:12, or leave it empty"),
});

export const ClipSchema = z
  .object({
    /** Seconds. */
    clipStart: z.number().min(0),
    clipEnd: z.number().min(0),
    clipTitle: z.string().trim().max(200, "Use at most 200 characters"),
  })
  .refine((value) => value.clipEnd - value.clipStart >= MIN_CLIP_SECONDS, {
    path: ["clipEnd"],
    message: `End at least ${String(MIN_CLIP_SECONDS)} second after the start`,
  });
export type ClipValues = z.infer<typeof ClipSchema>;

export const AUDIO_TRACK_ROLES = [
  { value: "alternate", label: "Another language or mix" },
  { value: "dub", label: "Dub" },
  { value: "description", label: "Audio description" },
  { value: "commentary", label: "Commentary" },
] as const;

export const AudioTrackUploadSchema = z.object({
  trackName: z.string().trim().max(200, "Use at most 200 characters"),
  trackLanguage: z
    .string()
    .trim()
    .refine((value) => value === "" || LANGUAGE_TAG.test(value), "Use a language code such as es or pt-BR"),
  trackRole: z.enum(["alternate", "dub", "description", "commentary"]),
});
export type AudioTrackUploadValues = z.infer<typeof AudioTrackUploadSchema>;
