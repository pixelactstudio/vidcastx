import { z } from "zod";

/** Same rule as the API: `en`, `pt-BR`, `zh-Hant`. */
const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;

/** A number of seconds typed into a text box, such as `12` or `12.5`. */
const SECONDS = /^\d+(\.\d+)?$/;

/** The shortest clip the API makes, in seconds. */
export const MIN_CLIP_SECONDS = 1;

/** `""` follows the organization's default (downloads) or the transcoder's (resolution). */
export const MediaSettingsSchema = z.object({
  mp4Support: z.enum(["", "none", "capped-1080p", "audio-only"]),
  maxResolution: z.enum(["", "720", "1080", "1440", "2160"]),
  /** Seconds into the video to take the poster at; `""` is automatic. */
  posterTime: z
    .string()
    .trim()
    .refine((value) => value === "" || SECONDS.test(value), "Enter seconds, such as 12 or 12.5, or leave it empty"),
});
export type MediaSettingsValues = z.infer<typeof MediaSettingsSchema>;

export const ClipSchema = z
  .object({
    clipStart: z.string().trim().regex(SECONDS, "Enter seconds, such as 0 or 12.5"),
    clipEnd: z.string().trim().regex(SECONDS, "Enter seconds, such as 30 or 42.5"),
    clipTitle: z.string().trim().max(200, "Use at most 200 characters"),
  })
  .refine((value) => Number(value.clipEnd) - Number(value.clipStart) >= MIN_CLIP_SECONDS, {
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
