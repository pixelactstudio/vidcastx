import { rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import type { MediaMtxHls } from "./readiness";

/**
 * The DVR window of a Low-Latency HLS session (L9 with L8).
 *
 * MediaMTX packages LL-HLS in memory and keeps a short window (`hlsSegmentCount`, the same for
 * every stream). A stream with a DVR window needs more than that behind the live edge, so the
 * worker copies each segment MediaMTX completes to the session folder, as it does with its own
 * HLS, and keeps the stream's window of them there:
 *
 * - `<rendition>-<MediaMTX file>`: the init section and the segments, byte for byte, under the
 *   names the playback API gives them (it reads them here once MediaMTX has dropped them);
 * - `ll-<rendition>-<media playlist>`: the index of the segments kept, in MediaMTX's numbering,
 *   which the API splices in front of MediaMTX's own playlist.
 *
 * Only complete segments are copied: parts and preload hints stay at the live edge, on MediaMTX.
 */

/** The prefix of an index on disk: `ll-<rendition>-<media playlist>`. */
export const ARCHIVE_INDEX_PREFIX = "ll-";

/** Segments kept on disk behind the index's window, for viewers still fetching them. */
export const ARCHIVE_MARGIN_SEGMENTS = 5;

const FETCH_TIMEOUT_MS = 5000;

/** A media playlist of MediaMTX (`video1_stream.m3u8`). */
const MEDIA_PLAYLIST = /^[0-9a-z]{1,32}_stream\.m3u8$/;
/** An init section or segment of MediaMTX (`<muxer prefix>_<stream>_init.mp4`, `…_seg<n>.mp4`). */
const MEDIA_FILE = /^[0-9a-f]{1,32}_[0-9a-z]{1,32}_(?:init|seg\d{1,12})\.mp4$/;
const URI_ATTRIBUTE = /URI="([^"]*)"/;

const MEDIA_SEQUENCE_TAG = "#EXT-X-MEDIA-SEQUENCE:";
const PROGRAM_DATE_TIME_TAG = "#EXT-X-PROGRAM-DATE-TIME:";
const EXTINF_TAG = "#EXTINF:";

/** One complete segment of a media playlist, in MediaMTX's numbering. */
export interface ArchivedSegment {
  msn: number;
  duration: number;
  /** Its `EXT-X-PROGRAM-DATE-TIME`; null when the playlist gave none and none could be worked out. */
  programDateTime: string | null;
  uri: string;
}

export interface MediaPlaylist {
  init: string;
  segments: ArchivedSegment[];
}

function uriOf(line: string): string | undefined {
  if (line.startsWith("#EXT-X-MEDIA:")) return URI_ATTRIBUTE.exec(line)?.[1];
  return line.startsWith("#") ? undefined : line;
}

/** The media playlists (video, and audio when there is any) a MediaMTX multivariant playlist names. */
export function mediaPlaylistsOf(multivariant: string): string[] {
  const names = new Set<string>();
  for (const raw of multivariant.split("\n")) {
    const uri = uriOf(raw.trim());
    if (uri !== undefined && MEDIA_PLAYLIST.test(uri)) names.add(uri);
  }
  return [...names];
}

/**
 * The init section and the complete segments of a MediaMTX media playlist (parts and preload
 * hints left out). Null when it has no media sequence or no init section yet.
 */
export function parseMediaPlaylist(text: string): MediaPlaylist | null {
  let mediaSequence: number | null = null;
  let init: string | null = null;
  let duration: number | null = null;
  let programDateTime: string | null = null;
  const segments: ArchivedSegment[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith(MEDIA_SEQUENCE_TAG)) mediaSequence = Number(line.slice(MEDIA_SEQUENCE_TAG.length));
    else if (line.startsWith("#EXT-X-MAP:")) init = URI_ATTRIBUTE.exec(line)?.[1] ?? null;
    else if (line.startsWith(PROGRAM_DATE_TIME_TAG)) programDateTime = line.slice(PROGRAM_DATE_TIME_TAG.length);
    else if (line.startsWith(EXTINF_TAG)) duration = Number.parseFloat(line.slice(EXTINF_TAG.length));
    else if (line !== "" && !line.startsWith("#") && duration !== null && mediaSequence !== null) {
      segments.push({ msn: mediaSequence + segments.length, duration, programDateTime, uri: line });
      duration = null;
      programDateTime = null;
    }
  }
  if (mediaSequence === null || !Number.isInteger(mediaSequence) || init === null || !MEDIA_FILE.test(init)) {
    return null;
  }
  return { init, segments: segments.filter((segment) => MEDIA_FILE.test(segment.uri)) };
}

/** The time a segment starts, from the one before it when MediaMTX did not say. */
function programDateTimeAfter(previous: ArchivedSegment | undefined): string | null {
  if (previous === undefined || previous.programDateTime === null) return null;
  const start = Date.parse(previous.programDateTime);
  return Number.isNaN(start) ? null : new Date(start + previous.duration * 1000).toISOString();
}

/** The newest segments whose durations add up to at most `windowSeconds`. */
export function segmentsInWindow(segments: readonly ArchivedSegment[], windowSeconds: number): ArchivedSegment[] {
  let total = 0;
  let first = segments.length;
  while (first > 0) {
    const duration = segments[first - 1]?.duration ?? 0;
    if (total + duration > windowSeconds) break;
    total += duration;
    first--;
  }
  return segments.slice(first);
}

/** The index the playback API reads: MediaMTX's numbering, its init section and each segment's time. */
export function archiveIndex(init: string, segments: readonly ArchivedSegment[]): string {
  const lines = ["#EXTM3U", `${MEDIA_SEQUENCE_TAG}${String(segments[0]?.msn ?? 0)}`, `#EXT-X-MAP:URI="${init}"`];
  for (const segment of segments) {
    if (segment.programDateTime !== null) lines.push(`${PROGRAM_DATE_TIME_TAG}${segment.programDateTime}`);
    lines.push(`${EXTINF_TAG}${segment.duration.toFixed(5)},`, segment.uri);
  }
  return `${lines.join("\n")}\n`;
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function removeIfPresent(file: string): Promise<void> {
  try {
    await unlink(file);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/** Write a file whole or not at all: a reader never sees half of it. */
async function writeAtomically(file: string, data: string | Uint8Array): Promise<void> {
  const temporary = `${file}.tmp`;
  await writeFile(temporary, data);
  await rename(temporary, file);
}

export interface ArchiveOptions {
  hls: MediaMtxHls;
  /** The session folder. */
  directory: string;
  /** The stream's DVR window. */
  windowSeconds: number;
  fetchImpl?: typeof fetch;
}

/** One rendition: a MediaMTX path, archived under its rendition name. */
export interface ArchivedPath {
  rendition: string;
  mtxPath: string;
}

class MediaMtxClient {
  readonly #hls: MediaMtxHls;
  readonly #fetch: typeof fetch;

  constructor(hls: MediaMtxHls, fetchImpl: typeof fetch) {
    this.#hls = hls;
    this.#fetch = fetchImpl;
  }

  /** A file of a MediaMTX path; null while MediaMTX does not have it (404). */
  async get(mtxPath: string, file: string): Promise<Response | null> {
    const encoded = mtxPath
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");
    const response = await this.#fetch(`${this.#hls.url}/${encoded}/${encodeURIComponent(file)}`, {
      headers: { authorization: `Bearer ${this.#hls.secret}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (response.ok) return response;
    await response.body?.cancel();
    if (response.status === 404) return null;
    throw new Error(`MediaMTX answered ${String(response.status)} for ${mtxPath}/${file}`);
  }
}

/** The copy of one MediaMTX media playlist: its init section, its segments and the index of them. */
class PlaylistArchive {
  readonly #client: MediaMtxClient;
  readonly #options: ArchiveOptions;
  readonly #path: ArchivedPath;
  readonly #playlist: string;
  #init: string | null = null;
  /** The segments on disk, oldest first: the index's window and the margin behind it. */
  #kept: ArchivedSegment[] = [];

  constructor(client: MediaMtxClient, options: ArchiveOptions, archivedPath: ArchivedPath, playlist: string) {
    this.#client = client;
    this.#options = options;
    this.#path = archivedPath;
    this.#playlist = playlist;
  }

  #file(name: string): string {
    return path.join(this.#options.directory, `${this.#path.rendition}-${name}`);
  }

  async #download(name: string): Promise<boolean> {
    const response = await this.#client.get(this.#path.mtxPath, name);
    if (response === null) return false;
    await writeAtomically(this.#file(name), new Uint8Array(await response.arrayBuffer()));
    return true;
  }

  /** Start over (MediaMTX restarted the path's muxer): what is on disk can no longer be played with the new numbering. */
  async #reset(init: string): Promise<boolean> {
    const stale = [...this.#kept.map((segment) => segment.uri), ...(this.#init === null ? [] : [this.#init])];
    this.#kept = [];
    this.#init = null;
    for (const name of stale) await removeIfPresent(this.#file(name));
    if (!(await this.#download(init))) return false;
    this.#init = init;
    return true;
  }

  async poll(): Promise<void> {
    const response = await this.#client.get(this.#path.mtxPath, this.#playlist);
    const playlist = response === null ? null : parseMediaPlaylist(await response.text());
    if (playlist === null) return;
    if (playlist.init !== this.#init && !(await this.#reset(playlist.init))) return;

    for (const segment of playlist.segments) {
      const last = this.#kept.at(-1);
      if (last !== undefined && segment.msn <= last.msn) continue;
      // A gap: MediaMTX dropped segments this archive never saw. The window restarts after it.
      if (last !== undefined && segment.msn !== last.msn + 1 && !(await this.#reset(playlist.init))) return;
      if (!(await this.#download(segment.uri))) break;
      this.#kept.push({
        ...segment,
        programDateTime: segment.programDateTime ?? programDateTimeAfter(this.#kept.at(-1)),
      });
    }
    await this.#trim();
  }

  /** Keep the window (and the margin behind it) on disk, and write the window's index. */
  async #trim(): Promise<void> {
    if (this.#init === null || this.#kept.length === 0) return;
    const listed = segmentsInWindow(this.#kept, this.#options.windowSeconds);
    const keepFrom = Math.max(0, this.#kept.length - listed.length - ARCHIVE_MARGIN_SEGMENTS);
    for (const segment of this.#kept.slice(0, keepFrom)) await removeIfPresent(this.#file(segment.uri));
    this.#kept = this.#kept.slice(keepFrom);
    await writeAtomically(
      path.join(this.#options.directory, `${ARCHIVE_INDEX_PREFIX}${this.#path.rendition}-${this.#playlist}`),
      archiveIndex(this.#init, listed),
    );
  }
}

/**
 * The DVR window of a low-latency session's renditions, copied from MediaMTX. `poll` (every
 * second or so: MediaMTX keeps a few seconds) copies what is new and drops what left the window.
 */
export class LowLatencyArchive {
  readonly #client: MediaMtxClient;
  readonly #options: ArchiveOptions;
  readonly #paths: readonly ArchivedPath[];
  /** Per path, its media playlists' archives, once MediaMTX's multivariant playlist named them. */
  readonly #playlists = new Map<string, PlaylistArchive[]>();

  constructor(paths: readonly ArchivedPath[], options: ArchiveOptions) {
    this.#client = new MediaMtxClient(options.hls, options.fetchImpl ?? fetch);
    this.#options = options;
    this.#paths = paths;
  }

  async #archivesOf(archivedPath: ArchivedPath): Promise<PlaylistArchive[]> {
    const known = this.#playlists.get(archivedPath.mtxPath);
    if (known) return known;
    const response = await this.#client.get(archivedPath.mtxPath, "index.m3u8");
    if (response === null) return [];
    const names = mediaPlaylistsOf(await response.text());
    if (names.length === 0) return [];
    const archives = names.map((name) => new PlaylistArchive(this.#client, this.#options, archivedPath, name));
    this.#playlists.set(archivedPath.mtxPath, archives);
    return archives;
  }

  async poll(): Promise<void> {
    const archives = await Promise.all(this.#paths.map((archivedPath) => this.#archivesOf(archivedPath)));
    await Promise.all(archives.flat().map((archive) => archive.poll()));
  }
}
