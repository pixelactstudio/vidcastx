import { KEYFRAME_INTERVAL_SECONDS } from "#app/features/live-streams/utils/obs-settings";

/** A live stream's input health as `GET /v1/live-streams/:id/health` returns it. */
export interface HealthSample {
  /** ISO 8601; Eden may hand it over as a Date. */
  measuredAt: string | Date;
  sampleSeconds: number;
  width: number | null;
  height: number | null;
  frameRate: number | null;
  videoBitrateKbps: number | null;
  keyframeIntervalSeconds: number | null;
}

/** The four readings of the health card, in the order they are shown. */
export interface HealthReading {
  id: "bitrate" | "frame-rate" | "resolution" | "keyframes";
  label: string;
  value: string;
}

/** An encoder set up in a way that hurts playback, and what to change. */
export interface HealthWarning {
  /** The reading it is about, which is marked. */
  id: "bitrate" | "keyframes";
  title: string;
  text: string;
}

/** Keyframe intervals within this much of 2 s count as 2 s (timestamps jitter). */
const KEYFRAME_TOLERANCE_SECONDS = 0.25;
/** Below this, the stream is too thin to look good at any common resolution. */
const LOW_BITRATE_KBPS = 500;

function frameRateValue(fps: number | null): string {
  if (fps === null) return "—";
  return `${Number.isInteger(fps) ? String(fps) : fps.toFixed(2)} fps`;
}

export function healthReadings(health: HealthSample): HealthReading[] {
  const { videoBitrateKbps: bitrate, width, height, keyframeIntervalSeconds: interval } = health;
  return [
    { id: "bitrate", label: "Bitrate", value: bitrate === null ? "—" : `${bitrate.toLocaleString("en-US")} kbps` },
    { id: "frame-rate", label: "Frame rate", value: frameRateValue(health.frameRate) },
    {
      id: "resolution",
      label: "Resolution",
      value: width === null || height === null ? "—" : `${String(width)}×${String(height)}`,
    },
    {
      id: "keyframes",
      label: "Keyframe interval",
      value: interval === null ? `Over ${String(health.sampleSeconds / 2)} s` : `${interval.toFixed(2)} s`,
    },
  ];
}

/** Empty when all is well. */
export function healthWarnings(health: HealthSample): HealthWarning[] {
  const warnings: HealthWarning[] = [];
  if (health.videoBitrateKbps !== null && health.videoBitrateKbps < LOW_BITRATE_KBPS) {
    warnings.push({
      id: "bitrate",
      title: "The bitrate is very low",
      text: "Viewers see a blurry picture. Raise the bitrate in the encoder: 6,000 kbps for 1080p.",
    });
  }
  const interval = health.keyframeIntervalSeconds;
  if (interval === null || Math.abs(interval - KEYFRAME_INTERVAL_SECONDS) > KEYFRAME_TOLERANCE_SECONDS) {
    const tooClose = interval !== null && interval < KEYFRAME_INTERVAL_SECONDS;
    warnings.push({
      id: "keyframes",
      title: tooClose ? "Keyframes are too close together" : "Keyframes are too far apart",
      text: `Set the keyframe interval in the encoder to ${String(KEYFRAME_INTERVAL_SECONDS)} s. Other intervals add delay and stalls.`,
    });
  }
  return warnings;
}

/** `measured 4 s ago` from the sample time and now. */
export function measuredAgo(measuredAt: string | Date, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - new Date(measuredAt).getTime()) / 1000));
  if (seconds < 60) return `Measured ${String(seconds)} s ago`;
  return `Measured ${String(Math.round(seconds / 60))} min ago`;
}
