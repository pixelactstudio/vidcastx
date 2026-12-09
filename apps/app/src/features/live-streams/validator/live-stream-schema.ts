import { z } from "zod";

/** The create form, field by field; the API checks the same limits. */
export const LiveStreamFormSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(200, "Use at most 200 characters"),
  folderId: z.string().nullable(),
  visibility: z.enum(["private", "public"]),
  mode: z.enum(["standard", "passthrough"]),
  reconnectWindowSeconds: z
    .number({ error: "Enter a number of seconds" })
    .int("Use whole seconds")
    .min(0, "Use 0 or more seconds")
    .max(1800, "Use at most 1800 seconds (30 minutes)"),
  recordingEnabled: z.boolean(),
});

export type LiveStreamForm = z.infer<typeof LiveStreamFormSchema>;

/** What `POST /v1/live-streams` takes from the form. */
export type CreateLiveStreamBody = LiveStreamForm;

export const DEFAULT_LIVE_STREAM_FORM: LiveStreamForm = {
  name: "",
  folderId: null,
  visibility: "private",
  mode: "standard",
  reconnectWindowSeconds: 60,
  recordingEnabled: true,
};

/** The form's values as the API takes them (the name trimmed). */
export function toCreateBody(form: LiveStreamForm): CreateLiveStreamBody {
  return { ...form, name: form.name.trim() };
}
