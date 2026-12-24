import { ARRIVAL_TIMESTAMP_OPTIONS, RTSP_INPUT_OPTIONS, STANDARD_ANALYSIS_OPTIONS } from "../ffmpeg/live-args";

/**
 * A browser publishing over WebRTC (WHIP) sends Opus audio and often VP8
 * video, which FLV (and so every RTMP platform) cannot carry. Its session is
 * re-encoded to H.264 and AAC on the way out: 1080p-class bitrate, keyframes
 * every 2 s (YouTube and Twitch ask for at most 4 s), packets stamped as they
 * arrive (as the standard ladder does for WebRTC input, whose RTP timestamps
 * stop advancing when read back over RTSP).
 */
const BROWSER_SOURCE_ENCODE = [
  "-c:v",
  "libx264",
  "-preset",
  "veryfast",
  "-tune",
  "zerolatency",
  "-pix_fmt",
  "yuv420p",
  "-b:v",
  "4500k",
  "-maxrate",
  "4500k",
  "-bufsize",
  "9000k",
  "-force_key_frames",
  "expr:gte(t,n_forced*2)",
  "-c:a",
  "aac",
  "-b:a",
  "160k",
  "-ar",
  "48000",
  "-ac",
  "2",
] as const;

export interface SimulcastArgsOptions {
  /** The session comes from a browser (WebRTC): re-encode to H.264 and AAC instead of copying. */
  browserSource?: boolean;
}

/**
 * Forward the live input to one RTMP or RTMPS server: the encoder's video
 * and audio copied into FLV, no re-encode, except for a browser source (see
 * `BROWSER_SOURCE_ENCODE`). `-progress` reports on stdout once a second, and
 * only after the output is open: on RTMP that means the server accepted the
 * publish, so the first report is the sign the target is live.
 */
export function buildSimulcastArgs(inputUrl: string, publishUrl: string, options: SimulcastArgsOptions = {}): string[] {
  const browser = options.browserSource === true;
  return [
    "-hide_banner",
    "-loglevel",
    "warning",
    "-nostdin",
    "-progress",
    "pipe:1",
    "-stats_period",
    "1",
    ...RTSP_INPUT_OPTIONS,
    ...(browser ? [...STANDARD_ANALYSIS_OPTIONS, ...ARRIVAL_TIMESTAMP_OPTIONS] : []),
    "-i",
    inputUrl,
    "-map",
    "0:v:0",
    // The trailing `?` keeps a silent stream working.
    "-map",
    "0:a:0?",
    ...(browser ? BROWSER_SOURCE_ENCODE : ["-c", "copy"]),
    "-f",
    "flv",
    // A live FLV has no duration or size to go back and fill in.
    "-flvflags",
    "no_duration_filesize",
    publishUrl,
  ];
}
