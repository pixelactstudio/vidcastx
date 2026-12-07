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
