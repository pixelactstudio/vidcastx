/**
 * Pure helpers for Low-Latency HLS playback (L9): composing a session's master playlist from
 * MediaMTX's per-rendition multivariant playlists, and naming MediaMTX's files on the playback API.
 *
 * MediaMTX (gohlslib) packages each path as one variant: a video media playlist
 * (`video1_stream.m3u8`) and, with sound, an audio rendition (`audio2_stream.m3u8`, group `audio`).
 * Its files are `<muxer prefix>_<stream>_init.mp4`, `…_seg<n>.mp4` and `…_part<n>.mp4`; the prefix
 * is random per muxer, so a name never comes back with other bytes.
 */

import { rewritePlaylistUris } from "./playlist";

/** A rendition name of a live session: a ladder rung (`720p`, `1080p60`) or `source` (passthrough). */
const RENDITION = /^[0-9a-z]{1,16}$/;
/** A media playlist of MediaMTX (`video1_stream.m3u8`). */
const MEDIA_PLAYLIST = /^[0-9a-z]{1,32}_stream\.m3u8$/;
/** An init section, segment or part of MediaMTX. */
const MEDIA_FILE = /^[0-9a-f]{1,32}_[0-9a-z]{1,32}_(?:init|seg\d{1,12}|part\d{1,12})\.mp4$/;
/** A low-latency file on the playback API: `<rendition>-<MediaMTX file>`. */
const PLAYBACK_FILE = /^([0-9a-z]{1,16})-([0-9a-f]{1,32}_[0-9a-z]{1,32}_(?:init|seg\d{1,12}|part\d{1,12})\.mp4)$/;

/** The relative URI prefix of the composed master's playlists (`ll/<rendition>/<playlist>`). */
const MASTER_PREFIX = "ll/";

export function isRenditionName(name: string): boolean {
  return RENDITION.test(name);
}

export function isMediaMtxPlaylist(file: string): boolean {
  return MEDIA_PLAYLIST.test(file);
}

/** The name a MediaMTX file of `rendition` has among a session's segments on the playback API. */
export function lowLatencyFileName(rendition: string, file: string): string | null {
  return RENDITION.test(rendition) && MEDIA_FILE.test(file) ? `${rendition}-${file}` : null;
}

/** The rendition and MediaMTX file a playback file name stands for, or null when it is not one. */
export function parseLowLatencyFileName(name: string): { rendition: string; file: string } | null {
  const match = PLAYBACK_FILE.exec(name);
  if (!match?.[1] || !match[2]) return null;
  return { rendition: match[1], file: match[2] };
}

/** What a rendition's MediaMTX multivariant playlist says: its variant, and its audio if it has any. */
export interface MediaMtxVariant {
  /** The `#EXT-X-STREAM-INF:` line. */
  streamInf: string;
  /** Its video (or only) media playlist. */
  uri: string;
  /** The `#EXT-X-MEDIA:TYPE=AUDIO` line and its playlist, when the stream has sound. */
  audio: { media: string; uri: string } | null;
}

const URI_ATTRIBUTE = /URI="([^"]*)"/;

/** Read MediaMTX's multivariant playlist of one path. Null when it has no usable variant. */
export function parseMediaMtxMultivariant(text: string): MediaMtxVariant | null {
  const lines = text.split("\n").map((line) => line.replace(/\r$/, "").trim());
  const infIndex = lines.findIndex((line) => line.startsWith("#EXT-X-STREAM-INF:"));
  const streamInf = lines[infIndex];
  const uri = lines.slice(infIndex + 1).find((line) => line !== "" && !line.startsWith("#"));
  if (infIndex === -1 || streamInf === undefined || uri === undefined || !isMediaMtxPlaylist(uri)) return null;

  const media = lines.find((line) => line.startsWith("#EXT-X-MEDIA:") && line.includes("TYPE=AUDIO"));
  const audioUri = media === undefined ? undefined : URI_ATTRIBUTE.exec(media)?.[1];
  const audio =
    media !== undefined && audioUri !== undefined && isMediaMtxPlaylist(audioUri) ? { media, uri: audioUri } : null;
  return { streamInf, uri, audio };
}

/** The value of `name` in an attribute list line, quotes removed. */
export function attributeOf(line: string, name: string): string | null {
  const match = new RegExp(`[:,]${name}=("[^"]*"|[^,]*)`).exec(line);
  const raw = match?.[1];
  if (raw === undefined) return null;
  return raw.startsWith('"') ? raw.slice(1, -1) : raw;
}

function withAttribute(line: string, name: string, value: string): string {
  const pattern = new RegExp(`([:,])${name}=("[^"]*"|[^,]*)`);
  return pattern.test(line) ? line.replace(pattern, `$1${name}=${value}`) : `${line},${name}=${value}`;
}

/** One rendition of a low-latency session, as the master playlist lists it. */
export interface LowLatencyRendition {
  name: string;
  /** BANDWIDTH of the worker's master playlist: the rung's nominal bitrate. */
  bandwidth: number | null;
  variant: MediaMtxVariant;
}

/** The renditions of the worker's master playlist (`720p.m3u8`, …), with their nominal BANDWIDTH, in order. */
export function workerRenditions(master: string): { name: string; bandwidth: number | null }[] {
  const lines = master.split("\n").map((line) => line.replace(/\r$/, "").trim());
  const renditions: { name: string; bandwidth: number | null }[] = [];
  for (const [index, line] of lines.entries()) {
    if (!line.endsWith(".m3u8") || line.startsWith("#")) continue;
    const name = line.slice(0, -".m3u8".length);
    if (!isRenditionName(name)) continue;
    const inf = lines.slice(0, index).findLast((previous) => previous.startsWith("#EXT-X-STREAM-INF:"));
    const value = inf === undefined ? null : attributeOf(inf, "BANDWIDTH");
    const bandwidth = value === null ? Number.NaN : Number(value);
    renditions.push({ name, bandwidth: Number.isFinite(bandwidth) && bandwidth > 0 ? bandwidth : null });
  }
  return renditions;
}

/**
 * The master playlist of a low-latency session: one variant per rendition, each its own MediaMTX
 * path, all sharing the first (highest) rendition's audio so a rendition switch never switches the
 * sound. URIs are relative (`ll/<rendition>/<playlist>`): the viewer's base URL and token are added
 * when it is served, so the result can be cached for every viewer.
 */
export function composeLowLatencyMaster(renditions: LowLatencyRendition[]): string {
  const audioSource = renditions.find((rendition) => rendition.variant.audio !== null);
  const lines = ["#EXTM3U", "#EXT-X-VERSION:9", "#EXT-X-INDEPENDENT-SEGMENTS"];
  if (audioSource?.variant.audio) {
    const { media, uri } = audioSource.variant.audio;
    lines.push(media.replace(URI_ATTRIBUTE, `URI="${MASTER_PREFIX}${audioSource.name}/${uri}"`));
  }
  for (const rendition of renditions) {
    let inf = rendition.variant.streamInf;
    const measured = Number(attributeOf(inf, "BANDWIDTH"));
    // MediaMTX measures BANDWIDTH from its segments; at the very start there may be none yet.
    if (!(measured > 0) && rendition.bandwidth !== null)
      inf = withAttribute(inf, "BANDWIDTH", String(rendition.bandwidth));
    if (!(measured > 0)) inf = inf.replace(/,AVERAGE-BANDWIDTH=[^,]*/, "");
    if (audioSource) inf = withAttribute(inf, "AUDIO", '"audio"');
    lines.push(inf, `${MASTER_PREFIX}${rendition.name}/${rendition.variant.uri}`);
  }
  return `${lines.join("\n")}\n`;
}

/** Point the composed master's relative playlists at `base` (the playback ID's routes), token included. */
export function rewriteLowLatencyMaster(master: string, base: string, query: string): string {
  return rewritePlaylistUris(master, (uri) => (uri.startsWith(MASTER_PREFIX) ? `${base}/${uri}${query}` : null));
}

/**
 * Point every init section, segment, part and preload hint of a MediaMTX media playlist at
 * `fileUrl` (the CDN or the playback API, like the live worker's segments). Anything else stays.
 */
export function rewriteLowLatencyMedia(playlist: string, rendition: string, fileUrl: (name: string) => string): string {
  return rewritePlaylistUris(playlist, (uri) => {
    const name = lowLatencyFileName(rendition, uri);
    return name === null ? null : fileUrl(name);
  });
}

/**
 * The DVR window of a low-latency session (L9 with L8): MediaMTX keeps a few seconds, so the live
 * worker copies each segment MediaMTX completes to the session folder and writes an index of the
 * window there (`ll-<rendition>-<media playlist>`, in MediaMTX's numbering). The playback API
 * lists those segments in front of MediaMTX's own: the edge keeps its parts and preload hints,
 * and the window behind it plays from the worker.
 */
export const ARCHIVE_INDEX_PREFIX = "ll-";

/** The worker's index of the DVR window of one low-latency media playlist. */
export function archiveIndexName(rendition: string, playlist: string): string {
  return `${ARCHIVE_INDEX_PREFIX}${rendition}-${playlist}`;
}

const MEDIA_SEQUENCE_TAG = "#EXT-X-MEDIA-SEQUENCE:";

/** One segment of the index (`MEDIA_FILE`), in MediaMTX's numbering. */
interface IndexedSegment {
  msn: number;
  duration: number;
  /** Its `#EXT-X-PROGRAM-DATE-TIME:` line, when the index has one. */
  programDateTime: string | null;
  uri: string;
}

/** The media sequence, init section and complete segments of a media playlist (MediaMTX's, or the worker's index). */
function readMediaPlaylist(text: string): { mediaSequence: number; init: string | null; segments: IndexedSegment[] } {
  let mediaSequence = 0;
  let init: string | null = null;
  let duration: number | null = null;
  let programDateTime: string | null = null;
  const segments: IndexedSegment[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\r$/, "").trim();
    if (line.startsWith(MEDIA_SEQUENCE_TAG)) mediaSequence = Number(line.slice(MEDIA_SEQUENCE_TAG.length));
    else if (line.startsWith("#EXT-X-MAP:")) init = URI_ATTRIBUTE.exec(line)?.[1] ?? null;
    else if (line.startsWith("#EXT-X-PROGRAM-DATE-TIME:")) programDateTime = line;
    else if (line.startsWith("#EXTINF:")) duration = Number.parseFloat(line.slice("#EXTINF:".length));
    else if (line !== "" && !line.startsWith("#") && duration !== null) {
      segments.push({ msn: mediaSequence + segments.length, duration, programDateTime, uri: line });
      duration = null;
      programDateTime = null;
    }
  }
  return { mediaSequence, init, segments };
}

/** Tags that start a segment's (or a part's) lines in a media playlist: the end of its header. */
const SEGMENT_TAGS = ["#EXT-X-PROGRAM-DATE-TIME:", "#EXTINF:", "#EXT-X-PART:", "#EXT-X-DISCONTINUITY", "#EXT-X-GAP"];

/**
 * Turn off delta updates (`CAN-SKIP-UNTIL`): a playlist with the DVR window in front is always
 * served whole, so a player must not ask for `_HLS_skip`.
 */
export function withoutDeltaUpdates(playlist: string): string {
  return playlist.replaceAll(/,CAN-SKIP-(?:UNTIL|DATERANGES)=[^,\n]*/g, "");
}

/**
 * MediaMTX's media playlist with the DVR window in front: the index's segments that come right
 * before MediaMTX's first one (same init section, no gap), as many as fit in `windowSeconds` with
 * MediaMTX's own. Anything else (another muxer, a gap, an empty index) leaves the playlist as it is:
 * the window is then MediaMTX's few seconds until the worker's copy catches up.
 */
export function spliceArchive(playlist: string, index: string, windowSeconds: number): string {
  const live = readMediaPlaylist(playlist);
  const archive = readMediaPlaylist(index);
  if (live.init === null || archive.init !== live.init || playlist.includes("#EXT-X-SKIP:")) return playlist;

  let total = live.segments.reduce((sum, segment) => sum + segment.duration, 0);
  const before: IndexedSegment[] = [];
  let expected = live.mediaSequence - 1;
  for (const segment of archive.segments.toReversed()) {
    if (segment.msn > expected) continue;
    if (segment.msn < expected || total + segment.duration > windowSeconds) break;
    before.unshift(segment);
    total += segment.duration;
    expected--;
  }
  const first = before[0];
  if (first === undefined) return playlist;

  const lines = playlist.split("\n");
  const start = lines.findIndex((line) => SEGMENT_TAGS.some((tag) => line.startsWith(tag)));
  const at = start === -1 ? lines.length : start;
  const inserted = before.flatMap((segment) => [
    ...(segment.programDateTime === null ? [] : [segment.programDateTime]),
    `#EXTINF:${segment.duration.toFixed(5)},`,
    segment.uri,
  ]);
  return [...lines.slice(0, at), ...inserted, ...lines.slice(at)]
    .map((line) => (line.startsWith(MEDIA_SEQUENCE_TAG) ? `${MEDIA_SEQUENCE_TAG}${String(first.msn)}` : line))
    .join("\n");
}
