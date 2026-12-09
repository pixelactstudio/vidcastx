import { z } from "zod";

import { assetTypeEnum, PLAYBACK_POLICIES } from "@vidcastx/database/schema/video-schema";
import { redis } from "@vidcastx/redis";

import type { Playable } from "./service";

/**
 * Backstop lifetime of a cached playback lookup. Every change a viewer can
 * see deletes the entry at once (`invalidatePlayable`); this only bounds how
 * long a missed invalidation could last.
 */
export const PLAYABLE_TTL_SECONDS = 60;

/** Playlist files never change once written; a re-transcode gets a new key (see `playlistVersion`). */
export const PLAYLIST_TTL_SECONDS = 24 * 60 * 60;

/** How long an invalidation generation is kept; far longer than any lookup takes. */
const GENERATION_TTL_SECONDS = 60 * 60;

function playableKey(playbackId: string): string {
  return `playback:lookup:${playbackId}`;
}

function generationKey(playbackId: string): string {
  return `playback:gen:${playbackId}`;
}

function playlistKey(storageKey: string, version: string): string {
  return `playback:playlist:${version}:${storageKey}`;
}

const CachedPlayable = z.object({
  playbackId: z.string(),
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
  captions: z.array(z.object({ language: z.string(), label: z.string(), storageKey: z.string() })),
  chapters: z.array(z.object({ start: z.number(), title: z.string() })),
});

function serialize(playable: Playable): string {
  const cached: z.input<typeof CachedPlayable> = {
    ...playable,
    storageKeys: [...playable.storageKeys],
    createdAt: playable.createdAt.toISOString(),
  };
  return JSON.stringify(cached);
}

function deserialize(raw: string): Playable | null {
  const value: unknown = JSON.parse(raw);
  const parsed = CachedPlayable.safeParse(value);
  if (!parsed.success) {
    // A shape from an older release: drop it and read the database instead.
    console.warn("[playback] Ignoring a cached lookup of an unexpected shape", parsed.error);
    return null;
  }
  return { ...parsed.data, storageKeys: new Map(parsed.data.storageKeys), createdAt: new Date(parsed.data.createdAt) };
}

/**
 * Store the lookup (KEYS[1]) only while the generation (KEYS[2]) is still
 * ARGV[1], with "" standing for no generation yet. Atomic, so a lookup that
 * read the database before an invalidation can never write its stale result
 * after it.
 */
const SET_IF_GENERATION = `
if (redis.call("GET", KEYS[2]) or "") == ARGV[1] then
  redis.call("SET", KEYS[1], ARGV[2], "EX", ARGV[3])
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
  load: (playbackId: string) => Promise<Playable | null>,
): Promise<Playable | null> {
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
    PLAYABLE_TTL_SECONDS,
  );
  return playable;
}

/**
 * Forget the cached lookup of `playbackId`. Call after the database change
 * is committed. Bumping the generation stops a lookup already in flight from
 * caching what it read before the change.
 */
export async function invalidatePlayable(playbackId: string): Promise<void> {
  await redis
    .multi()
    .incr(generationKey(playbackId))
    .expire(generationKey(playbackId), GENERATION_TTL_SECONDS)
    .del(playableKey(playbackId))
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
