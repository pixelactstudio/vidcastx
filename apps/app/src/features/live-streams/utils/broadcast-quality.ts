/** What the browser captures and how much it may send; the live worker scales down from it, never up. */
export const BROADCAST_QUALITIES = [
  { value: "1080p", label: "1080p · 4.5 Mb/s", width: 1920, height: 1080, maxBitrate: 4_500_000 },
  { value: "720p", label: "720p · 2.5 Mb/s", width: 1280, height: 720, maxBitrate: 2_500_000 },
  { value: "480p", label: "480p · 1.2 Mb/s", width: 854, height: 480, maxBitrate: 1_200_000 },
] as const;

export type BroadcastQuality = (typeof BROADCAST_QUALITIES)[number];

export const DEFAULT_BROADCAST_QUALITY: BroadcastQuality = BROADCAST_QUALITIES[1];

/** Room to spare over the video's bitrate: audio, overhead and a connection that varies. */
const HEADROOM = 1.5;

/** The upload speed check's line: the measured speed, and whether it carries `quality`. */
export function uploadVerdict(bitsPerSecond: number, quality: BroadcastQuality): { enough: boolean; text: string } {
  const enough = bitsPerSecond >= quality.maxBitrate * HEADROOM;
  const speed = `${(bitsPerSecond / 1_000_000).toFixed(1)} Mb/s`;
  return { enough, text: `${speed} · ${enough ? "enough" : "may not be enough"} for ${quality.value}` };
}
