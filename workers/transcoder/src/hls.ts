/** Sum of a media playlist's `#EXTINF` segment durations: how long the rendition plays. */
export function playlistDurationSeconds(playlist: string): number {
  let total = 0;
  for (const line of playlist.split("\n")) {
    const match = /^#EXTINF:([\d.]+)/.exec(line.trim());
    if (match?.[1]) total += Number.parseFloat(match[1]);
  }
  return total;
}
