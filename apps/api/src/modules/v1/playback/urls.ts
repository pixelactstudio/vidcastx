import { env } from "@server/env";

/** Base URL of a playback ID's routes on this API (no trailing slash). */
export function playbackBaseUrl(playbackId: string): string {
  return `${env.API_PUBLIC_URL}/api/v1/playback/${encodeURIComponent(playbackId)}`;
}

/**
 * The HLS URL handed to players. For a `signed` video the player must
 * append `?token=` (from `POST /v1/videos/:id/playback-token`).
 */
export function masterPlaylistUrl(playbackId: string): string {
  return `${playbackBaseUrl(playbackId)}/master.m3u8`;
}
