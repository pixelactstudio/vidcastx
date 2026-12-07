import { spawn } from "node:child_process";

import type { ProbeResult } from "./probe-output";
import { parseProbeOutput } from "./probe-output";

export type { ProbeResult } from "./probe-output";

/**
 * Extracts metadata from a video file using ffprobe.
 * Full stream info is requested so rotation side data/tags are available.
 */
export async function probeVideo(filePath: string): Promise<ProbeResult> {
  return new Promise((resolve, reject) => {
    const ffprobe = spawn("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", filePath]);

    let output = "";
    ffprobe.stdout.on("data", (data: Buffer) => (output += data.toString()));

    ffprobe.on("error", reject);
    ffprobe.on("close", (code) => {
      if (code !== 0) {
        reject(new Error("ffprobe failed to read video metadata"));
        return;
      }

      try {
        resolve(parseProbeOutput(JSON.parse(output)));
      } catch (error) {
        console.error("[FFmpeg] Failed to parse ffprobe output:", error);
        reject(new Error("Failed to parse ffprobe output."));
      }
    });
  });
}
