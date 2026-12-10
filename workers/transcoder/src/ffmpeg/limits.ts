import type { MediaToolOptions } from "@vidcastx/worker-kit/ffmpeg/run";

/** Added to every duration-based budget: start-up, seeking, and slow machines on short clips. */
const BUDGET_MARGIN_MS = 30 * 60 * 1000;
/** TRANSCODE_STALL_TIMEOUT_SECONDS and TRANSCODE_TIMEOUT_FACTOR when nothing else is said. */
export const DEFAULT_STALL_TIMEOUT_SECONDS = 600;
export const DEFAULT_TIMEOUT_FACTOR = 10;

/** The limits of one FFmpeg run, everything `MediaToolOptions` takes but the label. */
export type RunLimits = Omit<MediaToolOptions, "label">;

export interface LimitSettings {
  stallTimeoutSeconds: number;
  timeoutFactor: number;
}

const DEFAULT_LIMIT_SETTINGS: LimitSettings = {
  stallTimeoutSeconds: DEFAULT_STALL_TIMEOUT_SECONDS,
  timeoutFactor: DEFAULT_TIMEOUT_FACTOR,
};

/**
 * Total time an FFmpeg run over `durationSeconds` of video may take:
 * `factor` times the duration plus 30 minutes. Unknown duration: no total
 * budget, the stall timeout still applies.
 */
export function runBudgetMs(durationSeconds: number, factor: number): number | undefined {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return undefined;
  return Math.round(durationSeconds * factor * 1000) + BUDGET_MARGIN_MS;
}

/** The limits for a run over a video of `durationSeconds` (0 when unknown). */
export function limitsFor(durationSeconds: number, settings: LimitSettings = DEFAULT_LIMIT_SETTINGS): RunLimits {
  return {
    timeoutMs: runBudgetMs(durationSeconds, settings.timeoutFactor),
    stallTimeoutMs: settings.stallTimeoutSeconds * 1000,
  };
}
