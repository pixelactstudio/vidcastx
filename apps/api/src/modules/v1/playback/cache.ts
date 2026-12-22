import { z } from "zod";

import { CAPTION_KINDS } from "@vidcastx/database/schema/caption-schema";
import { LIVE_STREAM_LATENCIES, LIVE_STREAM_STATUSES } from "@vidcastx/database/schema/live-stream-schema";
import { AUDIO_TRACK_ROLES, AUDIO_TRACK_SOURCES, STATIC_RENDITION_NAMES } from "@vidcastx/database/schema/media-schema";
import { assetTypeEnum, PLAYBACK_POLICIES } from "@vidcastx/database/schema/video-schema";
import { redis } from "@vidcastx/redis";

import type { LivePlayable } from "./live";
import type { VideoPlayable } from "./service";

/**
 * Backstop lifetime of a cached playback lookup. Every change a viewer can
 * see deletes the entry at once (`invalidatePlayable`); this only bounds how
 * long a missed invalidation could last.
 */
export const PLAYABLE_TTL_SECONDS = 60;

/**
 * Lifetime of a cached live stream lookup. Its status moves invalidate it at
 * once too, but its sessions and recording change on their own; a second is
 * the same freshness as a live playlist.
 */
export const LIVE_PLAYABLE_TTL_MS = 1000;

/** Playlist files never change once written; a re-transcode gets a new key (see `playlistVersion`). */
export const PLAYLIST_TTL_SECONDS = 24 * 60 * 60;

/** How long an invalidation generation is kept; far longer than any lookup takes. */
const GENERATION_TTL_SECONDS = 60 * 60;

function playableKey(playbackId: string): string {
  return `playback:lookup:${playbackId}`;
}

function livePlayableKey(playbackId: string): string {
  return `playback:live:${playbackId}`;
}

function generationKey(playbackId: string): string {
  return `playback:gen:${playbackId}`;
}

/** An extra playback ID's video and policy (MKT-30), or `NO_ALIAS`. */
function aliasKey(playbackId: string): string {
  return `playback:alias:${playbackId}`;
}

/** Cached for a playback ID that is no extra ID, so the common lookup asks the database once a minute at most. */
const NO_ALIAS = "-";

const CachedAlias = z.object({ videoPlaybackId: z.string(), policy: z.enum(PLAYBACK_POLICIES) });

/** What an extra playback ID plays: its video (by the video's own playback ID) under its own policy. */
export type PlaybackAlias = z.infer<typeof CachedAlias>;

function playlistKey(storageKey: string, version: string): string {
  return `playback:playlist:${version}:${storageKey}`;
}

const CachedPlayable = z.object({
  kind: z.literal("video"),
  playbackId: z.string(),
  orgId: z.string(),
  policy: z.enum(PLAYBACK_POLICIES),
  storageKeys: z.array(z.tuple([z.enum(assetTypeEnum.enumValues), z.string()])),
  playlistVersion: z.string().nullable(),
  storyboardVersion: z.string().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  duration: z.number().nullable(),
  resolution: z.string().nullable(),
  aspectRatio: z.string().nullable(),
  createdAt: z.iso.datetime(),
  captions: z.array(
    z.object({
      language: z.string(),
      label: z.string(),
      storageKey: z.string(),
      // Cached before caption settings existed: read as plain subtitles until the minute-long entry expires.
      kind: z.enum(CAPTION_KINDS).default("subtitles"),
      isDefault: z.boolean().default(false),
      forced: z.boolean().default(false),
    }),
  ),
  chapters: z.array(z.object({ start: z.number(), title: z.string() })),
  videoId: z.string(),
  hasVideo: z.boolean(),
  encrypted: z.boolean(),
  audioTracks: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      language: z.string().nullable(),
      role: z.enum(AUDIO_TRACK_ROLES),
      source: z.enum(AUDIO_TRACK_SOURCES),
      playlistKey: z.string().nullable(),
      isDefault: z.boolean(),
    }),
  ),
  downloads: z.array(z.object({ name: z.enum(STATIC_RENDITION_NAMES), storageKey: z.string() })),
  sourceKey: z.string().nullable(),
  storageId: z.string(),
});

const CachedLivePlayable = z.object({
  kind: z.literal("live"),
  playbackId: z.string(),
  orgId: z.string(),
  policy: z.enum(PLAYBACK_POLICIES),
  streamId: z.string(),
  title: z.string(),
  createdAt: z.iso.datetime(),
  status: z.enum(LIVE_STREAM_STATUSES),
  dvrWindowSeconds: z.number().int().min(0),
  sessionId: z.string().nullable(),
  latency: z.enum(LIVE_STREAM_LATENCIES),
  // Cached before the start time was: read as unknown until the second-long entry expires.
  sessionStartedAt: z.iso.datetime().nullable().default(null),
  lastSessionEndedAt: z.iso.datetime().nullable(),
  // Cached before LIVE-14: read as none until the second-long entry expires.
  lastSessionId: z.string().nullable().default(null),
  recordingPlaybackId: z.string().nullable(),
  recordingPolicy: z.enum(PLAYBACK_POLICIES).nullable(),
  // Cached before live captions existed: read as off until the second-long entry expires.
  captionsLanguage: z.string().nullable().default(null),
  webrtc: z.boolean(),
  ingestServerId: z.string().nullable(),
});

/** Only a video's own playback ID is cached as a lookup (extra IDs resolve to it), so `videoPlaybackId` is implied. */
function serialize({ videoPlaybackId: _implied, ...playable }: VideoPlayable): string {
  const cached: z.input<typeof CachedPlayable> = {
    ...playable,
    storageKeys: [...playable.storageKeys],
    createdAt: playable.createdAt.toISOString(),
  };
  return JSON.stringify(cached);
}

function deserialize(raw: string): VideoPlayable | null {
  const value: unknown = JSON.parse(raw);
  const parsed = CachedPlayable.safeParse(value);
  if (!parsed.success) {
    // A shape from an older release: drop it and read the database instead.
    console.warn("[playback] Ignoring a cached lookup of an unexpected shape", parsed.error);
    return null;
  }
  return {
    ...parsed.data,
    videoPlaybackId: parsed.data.playbackId,
    storageKeys: new Map(parsed.data.storageKeys),
    createdAt: new Date(parsed.data.createdAt),
  };
}

function serializeLive(live: LivePlayable): string {
  const cached: z.input<typeof CachedLivePlayable> = {
    ...live,
    createdAt: live.createdAt.toISOString(),
    sessionStartedAt: live.sessionStartedAt?.toISOString() ?? null,
    lastSessionEndedAt: live.lastSessionEndedAt?.toISOString() ?? null,
  };
  return JSON.stringify(cached);
}

function deserializeLive(raw: string): LivePlayable | null {
  const value: unknown = JSON.parse(raw);
  const parsed = CachedLivePlayable.safeParse(value);
  if (!parsed.success) {
    console.warn("[playback] Ignoring a cached live lookup of an unexpected shape", parsed.error);
    return null;
  }
  const { createdAt, sessionStartedAt, lastSessionEndedAt } = parsed.data;
  return {
    ...parsed.data,
    createdAt: new Date(createdAt),
    sessionStartedAt: sessionStartedAt === null ? null : new Date(sessionStartedAt),
    lastSessionEndedAt: lastSessionEndedAt === null ? null : new Date(lastSessionEndedAt),
  };
}

/**
 * Store the lookup (KEYS[1]) for ARGV[3] milliseconds, only while the generation (KEYS[2]) is still
 * ARGV[1], with "" standing for no generation yet. Atomic, so a lookup that
 * read the database before an invalidation can never write its stale result
 * after it.
 */
const SET_IF_GENERATION = `
if (redis.call("GET", KEYS[2]) or "") == ARGV[1] then
  redis.call("SET", KEYS[1], ARGV[2], "PX", ARGV[3])
  return 1
end
return 0`;

/**
 * The playback lookup for `playbackId`, from Redis when cached, else from
 * `load` (the database). Only playable videos are cached: a miss always asks
 * the database again, so a video that becomes ready plays at once.
 */
export async function cachedPlayable(
  playbackId: string,
  load: (playbackId: string) => Promise<VideoPlayable | null>,
): Promise<VideoPlayable | null> {
  const [cached, generation] = await redis.mget(playableKey(playbackId), generationKey(playbackId));
  if (cached) {
    const playable = deserialize(cached);
    if (playable) return playable;
  }

  const playable = await load(playbackId);
  if (!playable) return null;
  await redis.eval(
    SET_IF_GENERATION,
    2,
    playableKey(playbackId),
    generationKey(playbackId),
    generation ?? "",
    serialize(playable),
    PLAYABLE_TTL_SECONDS * 1000,
  );
  return playable;
}

/**
 * Whether `playbackId` is an extra playback ID of a video, and what it plays, from Redis when cached
 * (either way), else from `load`. Revoking the ID invalidates it like any lookup (`invalidatePlayable`).
 */
export async function cachedPlaybackAlias(
  playbackId: string,
  load: (playbackId: string) => Promise<PlaybackAlias | null>,
): Promise<PlaybackAlias | null> {
  const [cached, generation] = await redis.mget(aliasKey(playbackId), generationKey(playbackId));
  if (cached === NO_ALIAS) return null;
  if (cached) {
    const value: unknown = JSON.parse(cached);
    const parsed = CachedAlias.safeParse(value);
    if (parsed.success) return parsed.data;
    console.warn("[playback] Ignoring a cached playback alias of an unexpected shape", parsed.error);
  }

  const alias = await load(playbackId);
  await redis.eval(
    SET_IF_GENERATION,
    2,
    aliasKey(playbackId),
    generationKey(playbackId),
    generation ?? "",
    alias ? JSON.stringify(alias) : NO_ALIAS,
    PLAYABLE_TTL_SECONDS * 1000,
  );
  return alias;
}

/** The cached live stream lookup of `playbackId`, if there is one; never reads the database. */
export async function peekLivePlayable(playbackId: string): Promise<LivePlayable | null> {
  const cached = await redis.get(livePlayableKey(playbackId));
  return cached ? deserializeLive(cached) : null;
}

/**
 * The live stream lookup for `playbackId`, from Redis when cached, else from
 * `load`, kept for `LIVE_PLAYABLE_TTL_MS` under the same invalidation
 * generation as videos.
 */
export async function cachedLivePlayable(
  playbackId: string,
  load: (playbackId: string) => Promise<LivePlayable | null>,
): Promise<LivePlayable | null> {
  const [cached, generation] = await redis.mget(livePlayableKey(playbackId), generationKey(playbackId));
  if (cached) {
    const live = deserializeLive(cached);
    if (live) return live;
  }

  const live = await load(playbackId);
  if (!live) return null;
  await redis.eval(
    SET_IF_GENERATION,
    2,
    livePlayableKey(playbackId),
    generationKey(playbackId),
    generation ?? "",
    serializeLive(live),
    LIVE_PLAYABLE_TTL_MS,
  );
  return live;
}

/**
 * Forget the cached lookup of `playbackId` (a video or a live stream). Call
 * after the database change is committed. Bumping the generation stops a lookup already in flight from
 * caching what it read before the change.
 */
export async function invalidatePlayable(playbackId: string): Promise<void> {
  await redis
    .multi()
    .incr(generationKey(playbackId))
    .expire(generationKey(playbackId), GENERATION_TTL_SECONDS)
    .del(playableKey(playbackId), livePlayableKey(playbackId), aliasKey(playbackId))
    .exec();
}

/**
 * A playlist file's text, from Redis when cached, else from `read` (storage).
 * `version` changes whenever the transcoder writes the playlists again, so a
 * re-transcode never serves the old files.
 */
export async function cachedPlaylist(
  storageKey: string,
  version: string,
  read: (storageKey: string) => Promise<string | null>,
): Promise<string | null> {
  const key = playlistKey(storageKey, version);
  const cached = await redis.get(key);
  if (cached !== null) return cached;

  const text = await read(storageKey);
  if (text !== null) await redis.set(key, text, "EX", PLAYLIST_TTL_SECONDS);
  return text;
}

const WatchPageDetails = z.object({ views: z.number(), tags: z.array(z.string()), summary: z.string().nullable() });

/** What only the watch page shows of a video. */
export type WatchPageDetails = z.infer<typeof WatchPageDetails>;

/** A video's watch page details, at most a minute old: a popular page must not ask the database per viewer. */
export async function cachedWatchPageDetails(
  playbackId: string,
  load: () => Promise<WatchPageDetails>,
): Promise<WatchPageDetails> {
  const key = `playback:details:${playbackId}`;
  const cached = await redis.get(key);
  if (cached) return WatchPageDetails.parse(JSON.parse(cached));
  const details = await load();
  await redis.set(key, JSON.stringify(details), "EX", PLAYABLE_TTL_SECONDS);
  return details;
}
