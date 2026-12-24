import type { CheckItem } from "#app/features/live-streams/components/broadcast-checklist";
import type { BroadcastSource, Captured } from "#app/features/live-streams/hooks/use-whip-broadcast";
import type { BroadcastQuality } from "#app/features/live-streams/utils/broadcast-quality";
import { uploadVerdict } from "#app/features/live-streams/utils/broadcast-quality";

interface ChecksInput {
  source: BroadcastSource;
  captured: Captured | null;
  /** Whether the microphone has picked up sound since it was opened. */
  heard: boolean;
  quality: BroadcastQuality;
  /** The measured upload speed in bits per second; null when the test failed, undefined while it runs. */
  uploadSpeed: number | null | undefined;
  recordingEnabled: boolean;
  /** The spoken language of live captions; null while they are off. */
  captionLanguage: string | null;
}

function deviceCheck(label: string, device: string | null, missing: string, size: Captured["size"] = null): CheckItem {
  if (device === null) return { label, detail: missing, state: "waiting" };
  const rate = size?.frameRate ? `, ${String(Math.round(size.frameRate))} fps` : "";
  const picture = size ? ` · ${String(size.width)}×${String(size.height)}${rate}` : "";
  return { label, detail: `${device || "Default device"}${picture}`, state: "ok" };
}

function microphoneCheck(captured: Captured | null, heard: boolean): CheckItem {
  const label = "Microphone allowed";
  if (captured?.microphone === null) return { label, detail: "No microphone: viewers hear nothing", state: "warning" };
  if (!captured) return { label, detail: "Choose a source to ask for it", state: "waiting" };
  return {
    label,
    detail: heard ? "Input level looks good" : "Say something to test it",
    state: heard ? "ok" : "waiting",
  };
}

function uploadCheck(speed: number | null | undefined, quality: BroadcastQuality): CheckItem {
  const label = "Upload speed";
  if (speed === undefined) return { label, detail: "Testing…", state: "waiting" };
  if (speed === null) return { label, detail: "Could not be tested", state: "warning" };
  const verdict = uploadVerdict(speed, quality);
  return { label, detail: verdict.text, state: verdict.enough ? "ok" : "warning" };
}

/** The pre-flight list for the chosen source. */
export function broadcastChecks(input: ChecksInput): CheckItem[] {
  const { source, captured } = input;
  // The size is that of the picture sent: the camera's alone, else the screen's.
  const cameraSize = source === "camera" ? (captured?.size ?? null) : null;
  const screenSize = source === "camera" ? null : (captured?.size ?? null);
  return [
    ...(source === "screen"
      ? []
      : [deviceCheck("Camera allowed", captured?.camera ?? null, "Choose a source to ask for it", cameraSize)]),
    microphoneCheck(captured, input.heard),
    ...(source === "camera"
      ? []
      : [deviceCheck("Screen shared", captured?.screen ?? null, "Choose what to share", screenSize)]),
    uploadCheck(input.uploadSpeed, input.quality),
    {
      label: "Recording",
      detail: input.recordingEnabled ? "Saved as a video after the session" : "Off: this session is not recorded",
      state: input.recordingEnabled ? "ok" : "warning",
    },
    ...(input.captionLanguage === null
      ? []
      : [{ label: "Live captions", detail: `On, in ${input.captionLanguage}`, state: "ok" as const }]),
  ];
}
