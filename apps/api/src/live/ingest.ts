/**
 * How encoders reach MediaMTX, and how MediaMTX paths map to live streams.
 *
 * Every stream publishes to the MediaMTX path `live/<live stream id>`. The
 * stream key (`<live stream id>_<secret>`, see `stream-key.ts`) travels as
 * the connection's password, never in the path, so it stays out of MediaMTX's
 * logs, its control API's path names and any file named after a path:
 *
 * - RTMP (FFmpeg): `rtmp://<host>:1935/live/<id>?pass=<stream key>`
 * - OBS: server `rtmp://<host>:1935/live`, stream key `<id>?pass=<stream key>`
 *   (OBS joins them with a `/`, which gives the RTMP URL above)
 * - SRT: `srt://<host>:8890?streamid=publish:live/<id>::<stream key>`
 *   (MediaMTX's `publish:path:user:pass` form, with an empty user)
 * - RTMPS, when configured: as RTMP on the RTMPS address
 *
 * MediaMTX hands the password to `POST /internal/live/auth`, which checks it
 * against the stream in the path.
 */

/** The MediaMTX path prefix of live streams. */
const LIVE_APP = "live";
const LIVE_PATH = /^live\/(ls_[0-9A-Za-z]{21})$/;

/** The MediaMTX path a live stream publishes to. */
export function livePath(liveStreamId: string): string {
  return `${LIVE_APP}/${liveStreamId}`;
}

/** The live stream ID of a MediaMTX path, or null when the path is not a live stream's. */
export function liveStreamIdFromPath(path: string): string | null {
  return LIVE_PATH.exec(path)?.[1] ?? null;
}

/** The ingest servers of this install, without a trailing slash. */
export interface IngestServers {
  rtmp: string;
  rtmps: string | null;
  srt: string;
}

/** Where an encoder connects, without the key: safe in every response and webhook. */
export function ingestEndpoints(servers: IngestServers) {
  return {
    /** OBS "Server" (and the base of the RTMP URL). */
    rtmpUrl: `${servers.rtmp}/${LIVE_APP}`,
    rtmpsUrl: servers.rtmps === null ? null : `${servers.rtmps}/${LIVE_APP}`,
    srtUrl: servers.srt,
  };
}

/** Ready-to-use publish settings with the stream key in them: returned only on create and on reset. */
export function publishSettings(servers: IngestServers, liveStreamId: string, streamKey: string) {
  const endpoints = ingestEndpoints(servers);
  const credentials = `?pass=${streamKey}`;
  return {
    /** OBS "Stream Key", used with `rtmpUrl` (or `rtmpsUrl`) as the server. */
    obsStreamKey: `${liveStreamId}${credentials}`,
    /** Full RTMP URL for FFmpeg and other tools. */
    rtmpPublishUrl: `${endpoints.rtmpUrl}/${liveStreamId}${credentials}`,
    rtmpsPublishUrl: endpoints.rtmpsUrl === null ? null : `${endpoints.rtmpsUrl}/${liveStreamId}${credentials}`,
    /** Full SRT URL for FFmpeg, OBS and other tools. */
    srtPublishUrl: `${endpoints.srtUrl}?streamid=publish:${livePath(liveStreamId)}::${streamKey}`,
  };
}

/**
 * The WHIP endpoint of a live stream on MediaMTX's WebRTC server (`webrtcBase`, no trailing slash).
 * A WHIP client POSTs its SDP offer there with `Authorization: Bearer <publish token>`.
 */
export function whipUrl(webrtcBase: string, liveStreamId: string): string {
  return `${webrtcBase}/${livePath(liveStreamId)}/whip`;
}
