import type { ParseProbeOptions, ProbeResult } from "./probe-output";
import { MediaInputError } from "./errors";
import { parseProbeOutput } from "./probe-output";
import { MediaToolError, runFfprobe } from "./run";

export type { AudioRole, AudioStreamInfo, FrameRate, HdrTransfer, ProbeResult } from "./probe-output";

/** How long ffprobe may take on one input before it is stopped. */
const DEFAULT_PROBE_TIMEOUT_MS = 120_000;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new MediaInputError("unreadable_input", "ffprobe printed no readable description", { cause: error });
  }
}

/**
 * Extracts metadata from a video file (or a stream URL) using ffprobe.
 * Full stream info is requested so rotation side data/tags are available.
 * `inputOptions` go before the input, e.g. `["-rtsp_transport", "tcp"]`.
 * A file ffprobe cannot read rejects with a `MediaInputError`
 * (`unreadable_input`); a probe that runs past its time limit with a
 * `MediaToolError`.
 */
export async function probeVideo(
  input: string,
  inputOptions: readonly string[] = [],
  timeoutMs = DEFAULT_PROBE_TIMEOUT_MS,
  parseOptions: ParseProbeOptions = {},
): Promise<ProbeResult> {
  let output: string;
  try {
    output = await runFfprobe([...inputOptions, "-show_streams", "-show_format", "-of", "json", input], {
      label: "probe",
      timeoutMs,
    });
  } catch (error) {
    if (error instanceof MediaToolError && error.failure === "exit") {
      throw new MediaInputError("unreadable_input", `ffprobe failed to read video metadata: ${error.stderrTail}`, {
        cause: error,
      });
    }
    throw error;
  }
  return parseProbeOutput(parseJson(output), parseOptions);
}
