import type { LiveStreamForm } from "#app/features/live-streams/validator/live-stream-schema";
import { CAPTION_LANGUAGES } from "#app/features/live-streams/validator/live-stream-schema";

/** What a closed section of the stream form says about what is in it. */
export function deliverySummary({ mode, latency, webrtcPlayback }: LiveStreamForm): string {
  const webrtc = webrtcPlayback ? ", WebRTC" : "";
  return `${mode === "standard" ? "Standard" : "Passthrough"} mode, ${latency} latency${webrtc}`;
}

export function sessionsSummary({
  recordingEnabled,
  reconnectWindowSeconds,
  dvrWindowMinutes,
}: LiveStreamForm): string {
  const dvr = dvrWindowMinutes > 0 ? `${String(dvrWindowMinutes)} min DVR` : "no DVR";
  const recorded = recordingEnabled ? "Recorded" : "Not recorded";
  return `${recorded}, ${String(reconnectWindowSeconds)} s to reconnect, ${dvr}`;
}

export function captionLanguageLabel(code: string): string {
  return CAPTION_LANGUAGES.find((language) => language.code === code)?.label ?? code;
}

export function captionsSummary({ liveCaptions, liveCaptionsLanguage }: LiveStreamForm): string {
  return liveCaptions ? `On, ${captionLanguageLabel(liveCaptionsLanguage)}` : "Off";
}

export function developerSummary({ externalId, passthrough }: LiveStreamForm): string {
  if (externalId.trim() !== "") return externalId.trim();
  return passthrough === "" ? "None" : "Passthrough set";
}
