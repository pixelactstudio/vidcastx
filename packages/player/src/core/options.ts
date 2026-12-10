/** Which caption track to show when a video loads. */
export type CaptionsPreference = { kind: "default" } | { kind: "off" } | { kind: "language"; language: string };

const LANGUAGE_TAG = /^[a-z]{2,3}(?:-[a-z\d]{2,8})*$/;
const HEX_COLOR = /^#?([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i;
const PRELOAD_VALUES = ["none", "metadata", "auto"] as const;
const MIN_RATE = 0.25;
const MAX_RATE = 4;
/** Share of the video (percent) the `progress` events report. */
export const PROGRESS_MILESTONES = [25, 50, 75, 100] as const;
/** The last milestone counts as reached this close to the end (seconds): players rarely sit exactly on it. */
const END_SLACK_SECONDS = 0.5;

export type Preload = (typeof PRELOAD_VALUES)[number];

/**
 * `default-captions`: a BCP 47 language (`en`, `pt-br`) to turn that track on, `off` to start
 * without captions; anything else leaves the stream's own default.
 */
export function parseCaptionsPreference(value: string | null | undefined): CaptionsPreference {
  const text = value?.trim().toLowerCase() ?? "";
  if (text === "off" || text === "false" || text === "none") return { kind: "off" };
  return LANGUAGE_TAG.test(text) ? { kind: "language", language: text } : { kind: "default" };
}

/** The part of a `TextTrack` the caption choice reads. */
export interface CaptionTrackInfo {
  kind: string;
  language: string;
}

function isCaptionKind(kind: string): boolean {
  return kind === "subtitles" || kind === "captions";
}

/**
 * The index of the caption track to show for `preference`: an exact language match first, then
 * the same base language (`pt` for `pt-br`, and the other way round). -1 shows none; null leaves
 * the tracks as the stream set them.
 */
export function pickCaptionTrack(
  tracks: readonly CaptionTrackInfo[],
  preference: CaptionsPreference,
): number | null {
  if (preference.kind === "default") return null;
  if (preference.kind === "off") return -1;
  const wanted = preference.language;
  const base = wanted.split("-")[0];
  const candidates = tracks.flatMap((track, index) =>
    isCaptionKind(track.kind) ? [{ index, language: track.language.toLowerCase() }] : [],
  );
  const exact = candidates.find((track) => track.language === wanted);
  if (exact) return exact.index;
  const sameBase = candidates.find((track) => track.language.split("-")[0] === base);
  return sameBase ? sameBase.index : -1;
}

/** `accent-color`: a hex colour (with or without `#`), lowercased; null for anything else. */
export function parseAccentColor(value: string | null | undefined): string | null {
  const match = HEX_COLOR.exec(value?.trim() ?? "");
  return match?.[1] ? `#${match[1].toLowerCase()}` : null;
}

/** Whether playback reached the `end-time` (seconds), where the player pauses. */
export function reachedEnd(time: number, endTime: number | null): boolean {
  return endTime !== null && time >= endTime;
}

/** `preload`: what the media element loads before playback (`none`, `metadata`, `auto`). */
export function parsePreload(value: string | null | undefined): Preload | null {
  const text = value?.trim().toLowerCase();
  return PRELOAD_VALUES.find((preload) => preload === text) ?? null;
}

/** `max-resolution`: the tallest rendition to play, such as `720` or `720p`; null for no cap. */
export function parseMaxResolution(value: string | null | undefined): number | null {
  const match = /^(\d{2,4})p?$/i.exec(value?.trim() ?? "");
  const height = match ? Number(match[1]) : 0;
  return height > 0 ? height : null;
}

/** The rendition sizes the media element can cap automatic quality selection at. */
export const AUTO_RESOLUTIONS = ["270p", "360p", "480p", "540p", "720p", "1080p", "1440p", "2160p"] as const;
export type AutoResolution = (typeof AUTO_RESOLUTIONS)[number];

/**
 * The cap for `max-resolution`: the largest standard size no taller than `maxHeight` (the smallest
 * one below that), or null for no cap.
 */
export function autoResolution(maxHeight: number | null): AutoResolution | null {
  if (maxHeight === null) return null;
  const fitting = AUTO_RESOLUTIONS.filter((resolution) => Number.parseInt(resolution, 10) <= maxHeight);
  return fitting.at(-1) ?? AUTO_RESOLUTIONS[0];
}

/** `playback-rate`: the speed to start at, from 0.25 to 4; null for anything else. */
export function parsePlaybackRate(value: string | null | undefined): number | null {
  const text = value?.trim() ?? "";
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const rate = Number(text);
  return rate >= MIN_RATE && rate <= MAX_RATE ? rate : null;
}

/**
 * The progress milestones (percent of the video) the playhead passed that `reached` does not hold
 * yet; adds them to it. Nothing until the duration is known and finite (never for live).
 */
export function crossedMilestones(reached: Set<number>, time: number, duration: number): number[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const crossed = PROGRESS_MILESTONES.filter((milestone) => {
    if (reached.has(milestone)) return false;
    const at = (duration * milestone) / 100;
    return milestone === 100 ? time >= duration - END_SLACK_SECONDS : time >= at;
  });
  for (const milestone of crossed) reached.add(milestone);
  return crossed;
}
