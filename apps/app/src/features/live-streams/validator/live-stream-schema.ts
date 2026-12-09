import { z } from "zod";

/**
 * The longest DVR window the API ever takes (24 hours). The form uses it until it knows this server's own
 * limit, which the API checks either way.
 */
export const DVR_CEILING_SECONDS = 24 * 60 * 60;

/** Spoken languages live captions offer; the API takes any ISO 639-1 code. */
export const CAPTION_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "pt", label: "Portuguese" },
  { code: "it", label: "Italian" },
  { code: "nl", label: "Dutch" },
  { code: "hi", label: "Hindi" },
  { code: "ja", label: "Japanese" },
  { code: "zh", label: "Chinese" },
] as const;

export const LOW_LATENCY_CAPTIONS_ERROR = "Live captions need standard latency: they trail live by a few seconds";

/** The create and settings forms, field by field; the API checks the same limits. `dvrMaxSeconds` is this server's. */
export function liveStreamFormSchema(dvrMaxSeconds: number) {
  const maxMinutes = Math.floor(dvrMaxSeconds / 60);
  return z
    .object({
      name: z.string().trim().min(1, "Enter a name").max(200, "Use at most 200 characters"),
      folderId: z.string().nullable(),
      visibility: z.enum(["private", "public"]),
      mode: z.enum(["standard", "passthrough"]),
      latency: z.enum(["standard", "low"]),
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
      liveCaptions: z.boolean(),
      liveCaptionsLanguage: z.string().regex(/^[a-z]{2}$/, "Choose a language"),
      webrtcPlayback: z.boolean(),
      externalId: z.string().trim().max(128, "Use at most 128 characters"),
      passthrough: z.string().max(1000, "Use at most 1000 characters"),
    })
    .superRefine((value, context) => {
      if (value.liveCaptions && value.latency === "low") {
        context.addIssue({ code: "custom", path: ["liveCaptions"], message: LOW_LATENCY_CAPTIONS_ERROR });
      }
    });
}

export type LiveStreamForm = z.infer<ReturnType<typeof liveStreamFormSchema>>;

/** What `POST /v1/live-streams` takes from the form. */
export interface CreateLiveStreamBody {
  name: string;
  folderId: string | null;
  visibility: "private" | "public";
  mode: "standard" | "passthrough";
  latency: "standard" | "low";
  reconnectWindowSeconds: number;
  dvrWindowSeconds: number;
  recordingEnabled: boolean;
  liveCaptions: boolean;
  liveCaptionsLanguage?: string;
  webrtcPlayback: boolean;
  externalId?: string | null;
  passthrough?: string | null;
}

export type UpdateLiveStreamBody = Partial<CreateLiveStreamBody>;

export const DEFAULT_LIVE_STREAM_FORM: LiveStreamForm = {
  name: "",
  folderId: null,
  visibility: "private",
  mode: "standard",
  latency: "standard",
  reconnectWindowSeconds: 60,
  dvrWindowMinutes: 0,
  recordingEnabled: true,
  liveCaptions: false,
  liveCaptionsLanguage: "en",
  webrtcPlayback: false,
  externalId: "",
  passthrough: "",
};

/**
 * The form's values as the API takes them: the name and external ID trimmed, the DVR window in seconds, the
 * caption language only with captions on, and the developer fields only when filled in.
 */
export function toCreateBody(form: LiveStreamForm): CreateLiveStreamBody {
  const { dvrWindowMinutes, liveCaptionsLanguage, externalId, passthrough, ...rest } = form;
  const body: CreateLiveStreamBody = { ...rest, name: form.name.trim(), dvrWindowSeconds: dvrWindowMinutes * 60 };
  if (form.liveCaptions) body.liveCaptionsLanguage = liveCaptionsLanguage;
  if (externalId.trim() !== "") body.externalId = externalId.trim();
  if (passthrough !== "") body.passthrough = passthrough;
  return body;
}

/** The settings a stream has now, as the form shows them. */
export interface LiveStreamSettings {
  name: string;
  folderId: string | null;
  visibility: "private" | "public";
  mode: "standard" | "passthrough";
  latency: "standard" | "low";
  reconnectWindowSeconds: number;
  dvrWindowSeconds: number;
  recordingEnabled: boolean;
  liveCaptions: boolean;
  liveCaptionsLanguage: string;
  webrtcPlayback: boolean;
  externalId: string | null;
  passthrough: string | null;
}

export function formFromStream(stream: LiveStreamSettings): LiveStreamForm {
  return {
    name: stream.name,
    folderId: stream.folderId,
    visibility: stream.visibility,
    mode: stream.mode,
    latency: stream.latency,
    reconnectWindowSeconds: stream.reconnectWindowSeconds,
    dvrWindowMinutes: Math.floor(stream.dvrWindowSeconds / 60),
    recordingEnabled: stream.recordingEnabled,
    liveCaptions: stream.liveCaptions,
    liveCaptionsLanguage: stream.liveCaptionsLanguage,
    webrtcPlayback: stream.webrtcPlayback,
    externalId: stream.externalId ?? "",
    passthrough: stream.passthrough ?? "",
  };
}

/** Only what the settings form changed, as `PATCH /v1/live-streams/:id` takes it. Emptied developer fields are `null`. */
export function toUpdateBody(stream: LiveStreamSettings, form: LiveStreamForm): UpdateLiveStreamBody {
  const next = toCreateBody(form);
  const patch: UpdateLiveStreamBody = {};
  if (next.name !== stream.name) patch.name = next.name;
  if (next.folderId !== stream.folderId) patch.folderId = next.folderId;
  if (next.visibility !== stream.visibility) patch.visibility = next.visibility;
  if (next.mode !== stream.mode) patch.mode = next.mode;
  if (next.latency !== stream.latency) patch.latency = next.latency;
  if (next.reconnectWindowSeconds !== stream.reconnectWindowSeconds) {
    patch.reconnectWindowSeconds = next.reconnectWindowSeconds;
  }
  // The form edits whole minutes: an untouched odd-second window from the API stays as it is.
  if (form.dvrWindowMinutes !== Math.floor(stream.dvrWindowSeconds / 60))
    patch.dvrWindowSeconds = next.dvrWindowSeconds;
  if (next.recordingEnabled !== stream.recordingEnabled) patch.recordingEnabled = next.recordingEnabled;
  if (next.liveCaptions !== stream.liveCaptions) patch.liveCaptions = next.liveCaptions;
  if (form.liveCaptions && form.liveCaptionsLanguage !== stream.liveCaptionsLanguage) {
    patch.liveCaptionsLanguage = form.liveCaptionsLanguage;
  }
  if (next.webrtcPlayback !== stream.webrtcPlayback) patch.webrtcPlayback = next.webrtcPlayback;
  const externalId = next.externalId ?? null;
  if (externalId !== stream.externalId) patch.externalId = externalId;
  const passthrough = next.passthrough ?? null;
  if (passthrough !== stream.passthrough) patch.passthrough = passthrough;
  return patch;
}
