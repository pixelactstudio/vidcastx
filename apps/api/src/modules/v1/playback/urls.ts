import { env } from "@server/env";

/** Base URL of a playback ID's routes on this API (no trailing slash). */
export function playbackBaseUrl(playbackId: string): string {
  return `${env.API_PUBLIC_URL}/api/v1/playback/${encodeURIComponent(playbackId)}`;
}

/** `?token=…` for a `signed` video's URLs, or nothing for a public one. */
export function tokenQuery(token: string | undefined): string {
  return token ? `?token=${encodeURIComponent(token)}` : "";
}

/**
 * The HLS URL handed to players. For a `signed` video the player must
 * append `?token=` (from `POST /v1/videos/:id/playback-token`), or pass
 * the token here to get it appended.
 */
export function masterPlaylistUrl(playbackId: string, token?: string): string {
  return `${playbackBaseUrl(playbackId)}/master.m3u8${tokenQuery(token)}`;
}

/** The poster image route (redirects to the stored thumbnail). */
export function posterUrl(playbackId: string, token?: string): string {
  return `${playbackBaseUrl(playbackId)}/thumbnail.jpg${tokenQuery(token)}`;
}

/** The hover-preview route (redirects to the stored preview clip). */
export function previewUrl(playbackId: string, token?: string): string {
  return `${playbackBaseUrl(playbackId)}/preview.webm${tokenQuery(token)}`;
}
