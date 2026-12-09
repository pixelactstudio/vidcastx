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

export interface HealthRow {
  label: string;
  value: string;
}

/** Keyframe intervals within this much of 2 s count as 2 s (timestamps jitter). */
const KEYFRAME_TOLERANCE_SECONDS = 0.25;
/** Below this, the stream is too thin to look good at any common resolution. */
const LOW_BITRATE_KBPS = 500;

function frameRateText(fps: number | null): string {
  if (fps === null) return "—";
  return `${Number.isInteger(fps) ? String(fps) : fps.toFixed(2)} fps`;
}

/** The four numbers the health card shows. */
export function healthRows(health: HealthSample): HealthRow[] {
  return [
    {
      label: "Bitrate",
      value:
        health.videoBitrateKbps === null ? "—" : `${health.videoBitrateKbps.toLocaleString("en-US")} kbps (video)`,
    },
    { label: "Frame rate", value: frameRateText(health.frameRate) },
    {
      label: "Resolution",
      value: health.width === null || health.height === null ? "—" : `${String(health.width)}×${String(health.height)}`,
    },
    {
      label: "Keyframe interval",
      value:
        health.keyframeIntervalSeconds === null
          ? `Over ${String(health.sampleSeconds / 2)} s`
          : `${health.keyframeIntervalSeconds.toFixed(2)} s`,
    },
  ];
}

/** Advice for an encoder that is set up in a way that hurts playback; empty when all is well. */
export function healthWarnings(health: HealthSample): string[] {
  const warnings: string[] = [];
  const interval = health.keyframeIntervalSeconds;
  if (interval === null || Math.abs(interval - KEYFRAME_INTERVAL_SECONDS) > KEYFRAME_TOLERANCE_SECONDS) {
    warnings.push(
      `Set the encoder's keyframe interval to ${String(KEYFRAME_INTERVAL_SECONDS)} s: segments are cut on keyframes, so other intervals add delay and stalls.`,
    );
  }
  if (health.videoBitrateKbps !== null && health.videoBitrateKbps < LOW_BITRATE_KBPS) {
    warnings.push("The bitrate is very low: viewers will see a blurry picture. Check the encoder's bitrate setting.");
  }
  return warnings;
}

/** `measured 4 s ago` from the sample time and now. */
export function measuredAgo(measuredAt: string | Date, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - new Date(measuredAt).getTime()) / 1000));
  if (seconds < 60) return `Measured ${String(seconds)} s ago`;
  return `Measured ${String(Math.round(seconds / 60))} min ago`;
}
