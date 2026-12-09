import { RTSP_INPUT_OPTIONS } from "../ffmpeg/live-args";

/**
 * Forward the live input to one RTMP or RTMPS server as it is: the
 * encoder's video and audio copied into FLV, no re-encode. `-progress`
 * reports on stdout once a second, and only after the output is open: on
 * RTMP that means the server accepted the publish, so the first report is
 * the sign the target is live.
 */
export function buildSimulcastArgs(inputUrl: string, publishUrl: string): string[] {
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
    "-i",
    inputUrl,
    "-map",
    "0:v:0",
    // The trailing `?` keeps a silent stream working.
    "-map",
    "0:a:0?",
    "-c",
    "copy",
    "-f",
    "flv",
    // A live FLV has no duration or size to go back and fill in.
    "-flvflags",
    "no_duration_filesize",
    publishUrl,
  ];
}
