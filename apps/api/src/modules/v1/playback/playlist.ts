/**
 * Pure HLS playlist helpers. The playback routes read playlists from the
 * (private) bucket and rewrite every URI in them: variant playlists to API
 * URLs, segments to short-lived presigned storage URLs.
 */

const URI_ATTRIBUTE = /URI="([^"]*)"/g;
const RENDITION_NAME = /^[\w-]+\.m3u8$/;

/** Returns the replacement for a URI, or `null` to keep it as is. */
export type UriRewriter = (uri: string) => string | null;

function isUriLine(line: string): boolean {
  return line.trim() !== "" && !line.startsWith("#");
}

/** Every URI a playlist references, in order: URI lines and `URI="…"` tag attributes. */
export function playlistUris(playlist: string): string[] {
  const uris: string[] = [];
  for (const raw of playlist.split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (isUriLine(line)) {
      uris.push(line.trim());
      continue;
    }
    for (const match of line.matchAll(URI_ATTRIBUTE)) {
      if (match[1]) uris.push(match[1]);
    }
  }
  return uris;
}

function rewriteLine(line: string, rewrite: UriRewriter): string {
  if (isUriLine(line)) return rewrite(line.trim()) ?? line;
  return line.replaceAll(URI_ATTRIBUTE, (whole, uri: string) => {
    const next = rewrite(uri);
    return next === null ? whole : `URI="${next}"`;
  });
}

/** Rewrite every URI in a playlist; tags, blank lines and line endings are kept. */
export function rewritePlaylistUris(playlist: string, rewrite: UriRewriter): string {
  return playlist
    .split("\n")
    .map((raw) => {
      const crlf = raw.endsWith("\r");
      const line = crlf ? raw.slice(0, -1) : raw;
      return rewriteLine(line, rewrite) + (crlf ? "\r" : "");
    })
    .join("\n");
}

/**
 * Resolve a playlist URI to a storage key inside `baseDir`. Returns `null`
 * for anything that could leave the video's directory: absolute URLs,
 * absolute paths, `..` segments or empty URIs.
 */
export function resolvePlaylistKey(baseDir: string, uri: string): string | null {
  if (uri === "" || uri.startsWith("/") || /^[a-z][\d+.a-z-]*:/i.test(uri)) return null;
  const segments = uri.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) return null;
  return `${baseDir}/${uri}`;
}

/** A variant playlist file name the playback API will serve (never the master, never a path). */
export function isRenditionPlaylistName(name: string): boolean {
  return name !== "master.m3u8" && RENDITION_NAME.test(name);
}

const SUBTITLES_GROUP = "subs";

export interface SubtitleTrack {
  /** BCP 47 language tag, e.g. `en`. */
  language: string;
  /** What the player shows in its captions menu. */
  name: string;
  /** Absolute URL of the subtitle media playlist (token included for signed videos). */
  uri: string;
  /** Shown without the viewer turning captions on (`DEFAULT=YES`). */
  default?: boolean;
  /** Forced narrative (`FORCED=YES`). */
  forced?: boolean;
  /** `captions` (SDH) adds the accessibility characteristics players use to offer it to deaf viewers. */
  kind?: "subtitles" | "captions";
}

/** RFC 8216 characteristics of closed captions (SDH) carried as WebVTT. */
const SDH_CHARACTERISTICS =
  "public.accessibility.transcribes-spoken-dialog,public.accessibility.describes-music-and-sound";

function subtitleMedia(track: SubtitleTrack): string {
  const name = track.name.replaceAll('"', "'");
  const attributes = [
    "TYPE=SUBTITLES",
    `GROUP-ID="${SUBTITLES_GROUP}"`,
    `NAME="${name}"`,
    `LANGUAGE="${track.language}"`,
    `DEFAULT=${track.default === true ? "YES" : "NO"}`,
    "AUTOSELECT=YES",
    ...(track.forced === true ? ["FORCED=YES"] : []),
    ...(track.kind === "captions" ? [`CHARACTERISTICS="${SDH_CHARACTERISTICS}"`] : []),
    `URI="${track.uri}"`,
  ];
  return `#EXT-X-MEDIA:${attributes.join(",")}`;
}

/**
 * Add WebVTT subtitles renditions to a master playlist: one
 * `#EXT-X-MEDIA:TYPE=SUBTITLES` per track, in order, before the first
 * variant, and every `#EXT-X-STREAM-INF` pointed at their group. A playlist
 * without variants, or no tracks, leaves the playlist unchanged.
 */
export function addSubtitleRenditions(master: string, tracks: readonly SubtitleTrack[]): string {
  const lines = master.split("\n");
  const firstVariant = lines.findIndex((line) => line.startsWith("#EXT-X-STREAM-INF:"));
  if (firstVariant === -1 || tracks.length === 0) return master;

  const linked = lines.map((line) =>
    line.startsWith("#EXT-X-STREAM-INF:") && !line.includes("SUBTITLES=")
      ? `${line.replace(/\r$/, "")},SUBTITLES="${SUBTITLES_GROUP}"${line.endsWith("\r") ? "\r" : ""}`
      : line,
  );
  return [
    ...linked.slice(0, firstVariant),
    ...tracks.map((track) => subtitleMedia(track)),
    ...linked.slice(firstVariant),
  ].join("\n");
}

/** A subtitle media playlist serving one WebVTT file for the whole video. */
export function subtitleMediaPlaylist(vttUrl: string, durationSeconds: number): string {
  const duration = Math.max(durationSeconds, 1);
  return [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    `#EXT-X-TARGETDURATION:${String(Math.ceil(duration))}`,
    "#EXT-X-MEDIA-SEQUENCE:0",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    `#EXTINF:${duration.toFixed(3)},`,
    vttUrl,
    "#EXT-X-ENDLIST",
    "",
  ].join("\n");
}
