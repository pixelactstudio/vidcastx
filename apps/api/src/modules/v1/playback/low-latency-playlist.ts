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
  const audio = media !== undefined && audioUri !== undefined && isMediaMtxPlaylist(audioUri) ? { media, uri: audioUri } : null;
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
    if (!(measured > 0) && rendition.bandwidth !== null) inf = withAttribute(inf, "BANDWIDTH", String(rendition.bandwidth));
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
export function rewriteLowLatencyMedia(
  playlist: string,
  rendition: string,
  fileUrl: (name: string) => string,
): string {
  return rewritePlaylistUris(playlist, (uri) => {
    const name = lowLatencyFileName(rendition, uri);
    return name === null ? null : fileUrl(name);
  });
}

