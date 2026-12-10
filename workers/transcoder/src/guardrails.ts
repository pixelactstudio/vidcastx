import type { ProbeResult } from "@vidcastx/worker-kit/ffmpeg/probe";

import { MediaInputError } from "@vidcastx/worker-kit/ffmpeg/errors";

/** Limits on what a source may be (TRANSCODE_MAX_*). A limit of 0 is off. */
export interface SourceLimits {
  maxDurationSeconds: number;
  maxSourceBytes: number;
  maxPixels: number;
  maxStreams: number;
  /** Margin kept free in the scratch directory on top of what the job needs. */
  minFreeBytes: number;
}

const over = (value: number, limit: number): boolean => limit > 0 && value > limit;

/** Reject a source file bigger than the limit, before it is downloaded. */
export function checkSourceSize(bytes: number, limits: SourceLimits): void {
  if (over(bytes, limits.maxSourceBytes)) {
    throw new MediaInputError(
      "input_too_large",
      `the source is ${String(bytes)} bytes, over the ${String(limits.maxSourceBytes)} byte limit`,
    );
  }
}

/** Reject a probed source longer, larger or with more streams than the limits, before it is encoded. */
export function checkSource(probe: ProbeResult, limits: SourceLimits): void {
  if (over(probe.duration, limits.maxDurationSeconds)) {
    throw new MediaInputError(
      "input_too_long",
      `the source runs ${String(Math.round(probe.duration))} s, over the ${String(limits.maxDurationSeconds)} s limit`,
    );
  }
  if (over(probe.width * probe.height, limits.maxPixels)) {
    throw new MediaInputError(
      "input_too_large",
      `the source is ${String(probe.width)}x${String(probe.height)}, over the ${String(limits.maxPixels)} pixel limit`,
    );
  }
  if (over(probe.streamCount, limits.maxStreams)) {
    throw new MediaInputError(
      "input_too_large",
      `the source has ${String(probe.streamCount)} streams, over the limit of ${String(limits.maxStreams)}`,
    );
  }
}
