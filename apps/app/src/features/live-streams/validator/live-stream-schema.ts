import { z } from "zod";

/**
 * The longest DVR window the API ever takes (24 hours). The form uses it until it knows this server's own
 * limit, which the API checks either way.
 */
export const DVR_CEILING_SECONDS = 24 * 60 * 60;

/** The create form, field by field; the API checks the same limits. `dvrMaxSeconds` is this server's. */
export function liveStreamFormSchema(dvrMaxSeconds: number) {
  const maxMinutes = Math.floor(dvrMaxSeconds / 60);
  return z.object({
    name: z.string().trim().min(1, "Enter a name").max(200, "Use at most 200 characters"),
    folderId: z.string().nullable(),
    visibility: z.enum(["private", "public"]),
    mode: z.enum(["standard", "passthrough"]),
    reconnectWindowSeconds: z
      .number({ error: "Enter a number of seconds" })
      .int("Use whole seconds")
      .min(0, "Use 0 or more seconds")
      .max(1800, "Use at most 1800 seconds (30 minutes)"),
    dvrWindowMinutes: z
      .number({ error: "Enter a number of minutes" })
      .int("Use whole minutes")
      .min(0, "Use 0 or more minutes")
      .max(
        maxMinutes,
        maxMinutes === 0
          ? "DVR is off on this server: use 0"
          : `Use at most ${String(maxMinutes)} minutes on this server`,
      ),
    recordingEnabled: z.boolean(),
  });
}

export type LiveStreamForm = z.infer<ReturnType<typeof liveStreamFormSchema>>;

/** What `POST /v1/live-streams` takes from the form. */
export type CreateLiveStreamBody = Omit<LiveStreamForm, "dvrWindowMinutes"> & { dvrWindowSeconds: number };

export const DEFAULT_LIVE_STREAM_FORM: LiveStreamForm = {
  name: "",
  folderId: null,
  visibility: "private",
  mode: "standard",
  reconnectWindowSeconds: 60,
  dvrWindowMinutes: 0,
  recordingEnabled: true,
};

/** The form's values as the API takes them (the name trimmed, the DVR window in seconds). */
export function toCreateBody(form: LiveStreamForm): CreateLiveStreamBody {
  const { dvrWindowMinutes, ...rest } = form;
  return { ...rest, name: form.name.trim(), dvrWindowSeconds: dvrWindowMinutes * 60 };
}
