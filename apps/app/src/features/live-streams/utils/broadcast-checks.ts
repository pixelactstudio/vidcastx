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
}

function deviceCheck(label: string, device: string | null, missing: string): CheckItem {
  return device === null
    ? { label, detail: missing, state: "waiting" }
    : { label, detail: device || "Default device", state: "ok" };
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
  return [
    ...(source === "screen"
      ? []
      : [deviceCheck("Camera allowed", captured?.camera ?? null, "Choose a source to ask for it")]),
    microphoneCheck(captured, input.heard),
    ...(source === "camera" ? [] : [deviceCheck("Screen shared", captured?.screen ?? null, "Choose what to share")]),
    uploadCheck(input.uploadSpeed, input.quality),
    {
      label: "Recording",
      detail: input.recordingEnabled ? "Saved as a video after the session" : "Off: this session is not recorded",
      state: input.recordingEnabled ? "ok" : "warning",
    },
  ];
}
