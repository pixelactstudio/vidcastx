import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";

import { TONE_MAP_FILTER_NAMES } from "@vidcastx/worker-kit/ffmpeg/filters";

const run = promisify(execFile);

/** The filter names in `ffmpeg -filters` output: the second column of each filter line. */
export function parseFilterNames(listing: string): Set<string> {
  const names = new Set<string>();
  for (const line of listing.split("\n")) {
    const match = /^\s[A-Z.|]{2,3}\s+(\w+)\s+\S+->\S+/.exec(line);
    if (match?.[1]) names.add(match[1]);
  }
  return names;
}

/** `zscale` tone mapping when this FFmpeg has zimg and `tonemap`, else the `none` fallback. */
export function toneMappingFor(filters: ReadonlySet<string>): ToneMapping {
  return TONE_MAP_FILTER_NAMES.every((name) => filters.has(name)) ? "zscale" : "none";
}

let detected: Promise<ToneMapping> | undefined;

/**
 * How this machine's FFmpeg tone-maps HDR, asked once. A build without zimg
 * (`--enable-libzimg`) falls back to `none` and says so once in the log.
 */
export function detectToneMapping(onFallback: () => void): Promise<ToneMapping> {
  detected ??= run("ffmpeg", ["-hide_banner", "-filters"]).then(
    ({ stdout }) => {
      const toneMapping = toneMappingFor(parseFilterNames(stdout));
      if (toneMapping === "none") onFallback();
      return toneMapping;
    },
    (error: unknown) => {
      // Ask again next time: a missing binary may be a passing state of the machine.
      detected = undefined;
      throw error;
    },
  );
  return detected;
}

/** True when `ffmpeg -version` runs: the binary is installed and starts. */
export async function ffmpegRuns(): Promise<boolean> {
  try {
    await run("ffmpeg", ["-version"]);
    return true;
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    console.error("[health] ffmpeg -version failed", error);
    return false;
  }
}
