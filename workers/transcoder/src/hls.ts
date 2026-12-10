/** Sum of a media playlist's `#EXTINF` segment durations: how long the rendition plays. */
export function playlistDurationSeconds(playlist: string): number {
  let total = 0;
  for (const line of playlist.split("\n")) {
    const match = /^#EXTINF:([\d.]+)/.exec(line.trim());
    if (match?.[1]) total += Number.parseFloat(match[1]);
  }
  return total;
}

/** Content types of the files an HLS ladder is made of: playlists, MPEG-TS and fMP4 segments, fMP4 init segments. */
const LADDER_CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".m3u8": "application/vnd.apple.mpegurl",
  ".ts": "video/MP2T",
  ".m4s": "video/iso.segment",
  ".mp4": "video/mp4",
};

/** The content type to store a ladder file with, by its extension. */
export function ladderContentType(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return LADDER_CONTENT_TYPES[dot === -1 ? "" : fileName.slice(dot)] ?? "application/octet-stream";
}
