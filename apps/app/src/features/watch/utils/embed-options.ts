import { z } from "zod";

import type { AppPlayerOptions } from "#app/components/app-player";
import { parseStartTime } from "#app/lib/start-time";

/** What a link's query string can ask of the player, after validation. */
export interface PlayerOptions {
  autoplay?: boolean;
  muted?: boolean;
  loop?: boolean;
  /** False hides the controls (a background loop). */
  controls?: boolean;
  /** A caption language to turn on (`en`, `pt-br`), or `off`. */
  captions?: string;
  /** Accent colour of the controls, `#rrggbb`. */
  color?: string;
  /** Seconds. */
  startTime?: number;
  /** Seconds: the player pauses there. */
  endTime?: number;
  preload?: "none" | "metadata" | "auto";
  /** The tallest rendition to play, such as 720. */
  maxResolution?: number;
  /** The speed to start at. */
  playbackRate?: number;
  /** Count no view and keep no viewer ID. */
  noTracking?: boolean;
}

/** `1`, `true`, `yes` and `0`, `false`, `no`; anything else is dropped. */
const Switch = z
  .unknown()
  .transform((raw) => {
    const text = typeof raw === "boolean" || typeof raw === "number" ? String(raw) : raw;
    if (text === "1" || text === "true" || text === "yes") return true;
    if (text === "0" || text === "false" || text === "no") return false;
    return undefined;
  })
  .optional();

const Time = z
  .unknown()
  .transform((raw) => parseStartTime(raw))
  .optional();

function optionalText(pattern: RegExp, normalize: (text: string) => string) {
  return z
    .unknown()
    .transform((raw) => {
      const text = typeof raw === "string" || typeof raw === "number" ? String(raw).trim() : "";
      return pattern.test(text) ? normalize(text) : undefined;
    })
    .optional();
}

/**
 * The query string of `/embed/:playbackId` and `/v/:playbackId`. Every value is optional and an
 * unusable one is dropped, so a mangled link still plays the video.
 */
export const EmbedSearchSchema = z.object({
  token: z.string().min(1).max(4096).optional().catch(undefined),
  /** Start time, as on YouTube links (`t=1m30s`). `start` is the same and wins. */
  t: Time,
  start: Time,
  end: Time,
  autoplay: Switch,
  muted: Switch,
  loop: Switch,
  controls: Switch,
  captions: optionalText(/^(?:off|[a-z]{2,3}(?:-[a-z\d]{2,8})*)$/i, (text) => text.toLowerCase()),
  color: optionalText(/^#?(?:[\da-f]{3}|[\da-f]{6})$/i, (text) => `#${text.replace(/^#/, "").toLowerCase()}`),
  preload: optionalText(/^(?:none|metadata|auto)$/i, (text) => text.toLowerCase()),
  quality: optionalText(/^\d{3,4}p?$/i, (text) => text.replace(/p$/i, "")),
  speed: optionalText(/^\d+(?:\.\d+)?$/, (text) => text),
  dnt: Switch,
});

export type EmbedSearch = z.infer<typeof EmbedSearchSchema>;

const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

function preloadOf(value: string | undefined): PlayerOptions["preload"] {
  return value === "none" || value === "metadata" || value === "auto" ? value : undefined;
}

function speedOf(value: string | undefined): number | undefined {
  const speed = value === undefined ? Number.NaN : Number(value);
  return speed >= MIN_SPEED && speed <= MAX_SPEED ? speed : undefined;
}

/** The player options a validated query string asks for. */
export function playerOptionsFromSearch(search: EmbedSearch): PlayerOptions {
  const startTime = search.start ?? search.t;
  const endTime =
    search.end !== undefined && (startTime === undefined || search.end > startTime) ? search.end : undefined;
  const quality = search.quality === undefined ? undefined : Number(search.quality);
  const options: PlayerOptions = {};
  if (search.autoplay !== undefined) options.autoplay = search.autoplay;
  if (search.muted !== undefined) options.muted = search.muted;
  if (search.loop !== undefined) options.loop = search.loop;
  if (search.controls !== undefined) options.controls = search.controls;
  if (search.captions !== undefined) options.captions = search.captions;
  if (search.color !== undefined) options.color = search.color;
  if (startTime !== undefined) options.startTime = startTime;
  if (endTime !== undefined) options.endTime = endTime;
  const preload = preloadOf(search.preload);
  if (preload) options.preload = preload;
  if (quality !== undefined && quality > 0) options.maxResolution = quality;
  const speed = speedOf(search.speed);
  if (speed !== undefined) options.playbackRate = speed;
  if (search.dnt === true) options.noTracking = true;
  return options;
}

/** The `AppPlayer` options for what the link asked. */
export function appPlayerOptions(options: PlayerOptions): AppPlayerOptions {
  const props: AppPlayerOptions = {};
  if (options.autoplay !== undefined) props.autoplay = options.autoplay;
  if (options.muted !== undefined) props.muted = options.muted;
  if (options.loop !== undefined) props.loop = options.loop;
  if (options.controls === false) props.noControls = true;
  if (options.captions !== undefined) props.defaultCaptions = options.captions;
  if (options.color !== undefined) props.accentColor = options.color;
  if (options.endTime !== undefined) props.endTime = options.endTime;
  if (options.preload !== undefined) props.preload = options.preload;
  if (options.maxResolution !== undefined) props.maxResolution = options.maxResolution;
  if (options.playbackRate !== undefined) props.playbackRate = options.playbackRate;
  if (options.noTracking === true) {
    props.disableTracking = true;
    props.disableViewerId = true;
  }
  return props;
}
