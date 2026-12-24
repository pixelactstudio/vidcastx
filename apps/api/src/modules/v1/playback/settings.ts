import { env } from "@server/env";

import type { PlaybackGrant } from "./delivery";

/**
 * Playback lifetimes, read once from the environment. Mutable so tests can
 * change them.
 */
export const playbackSettings = {
  /** Presigned segment, caption and storyboard URLs (`PLAYBACK_SEGMENT_URL_TTL_SECONDS`). */
  segmentUrlTtlSeconds: env.PLAYBACK_SEGMENT_URL_TTL_SECONDS,
  /** A playback token's lifetime when the request names none (`PLAYBACK_TOKEN_DEFAULT_TTL_SECONDS`). */
  tokenDefaultTtlSeconds: env.PLAYBACK_TOKEN_DEFAULT_TTL_SECONDS,
  /** The longest playback token anyone may ask for (`PLAYBACK_TOKEN_MAX_TTL_SECONDS`). */
  tokenMaxTtlSeconds: env.PLAYBACK_TOKEN_MAX_TTL_SECONDS,
  /** A viewer counts once per video within this window (`PLAYBACK_VIEW_DEDUPE_SECONDS`). */
  viewDedupeSeconds: env.PLAYBACK_VIEW_DEDUPE_SECONDS,
};

/**
 * Seconds a presigned URL handed to this viewer may stay valid: the segment
 * lifetime, but never past a signed video's playback token, so a short token
 * cannot be stretched into long-lived storage URLs. At least one second.
 */
export function presignSeconds(grant: Pick<PlaybackGrant, "expiresAt"> | undefined, now = new Date()): number {
  const lifetime = playbackSettings.segmentUrlTtlSeconds;
  if (!grant) return lifetime;
  const left = Math.floor((grant.expiresAt.getTime() - now.getTime()) / 1000);
  return Math.max(1, Math.min(lifetime, left));
}

/**
 * The lifetime of a playback token a caller asked for: `fallback` (the
 * organization's default, else the server's) when they named none, capped by
 * the server's maximum, or a refusal when they asked for longer than that.
 */
export function playbackTokenTtl(
  requested: number | undefined,
  fallback: number = playbackSettings.tokenDefaultTtlSeconds,
): { ok: true; ttlSeconds: number } | { ok: false; error: string } {
  if (requested !== undefined && requested > playbackSettings.tokenMaxTtlSeconds) {
    return {
      ok: false,
      error: `ttlSeconds is longer than this server allows (${String(playbackSettings.tokenMaxTtlSeconds)} seconds)`,
    };
  }
  return { ok: true, ttlSeconds: Math.min(requested ?? fallback, playbackSettings.tokenMaxTtlSeconds) };
}
