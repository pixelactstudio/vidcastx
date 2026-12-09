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

/** The HLS subtitle media playlist of a caption track (referenced from the master playlist). */
export function subtitlePlaylistUrl(playbackId: string, language: string, token?: string): string {
  return `${playbackBaseUrl(playbackId)}/subtitles/${encodeURIComponent(language)}.m3u8${tokenQuery(token)}`;
}

/** The WebVTT captions route (redirects to the stored file). */
export function captionsUrl(playbackId: string, language: string, token?: string): string {
  return `${playbackBaseUrl(playbackId)}/captions/${encodeURIComponent(language)}.vtt${tokenQuery(token)}`;
}

/** Who may fetch a segment URL: anyone (`public` video), or a holder of a valid token (`signed`). */
export type SegmentAccess = "public" | "signed";

/** The path prefix of a video's segments; a Bunny token for a signed video covers exactly this. */
export function segmentsPathPrefix(playbackId: string, access: SegmentAccess): string {
  return `/api/v1/playback/${encodeURIComponent(playbackId)}/segments/${access}/`;
}

/**
 * The stable path of one segment on the CDN (and on this API, its origin). `version` changes when
 * the video is transcoded again, so a cached copy never outlives the file it was made from.
 */
export function segmentPath(playbackId: string, access: SegmentAccess, version: string, file: string): string {
  return `${segmentsPathPrefix(playbackId, access)}${encodeURIComponent(version)}/${encodeURIComponent(file)}`;
}

/** The storyboard WebVTT route: scrub-preview cues pointing at presigned sprite sheets. */
export function storyboardUrl(playbackId: string, token?: string): string {
  return `${playbackBaseUrl(playbackId)}/storyboard.vtt${tokenQuery(token)}`;
}

/** Who may fetch a segment URL: anyone (`public`), or a holder of a valid token (`signed`). */
export type SegmentAccess = "public" | "signed";

/** The path prefix of a playback ID's segments (the shape B6's CDN origin route uses). */
export function segmentsPathPrefix(playbackId: string, access: SegmentAccess): string {
  return `/api/v1/playback/${encodeURIComponent(playbackId)}/segments/${access}/`;
}

/**
 * The stable path of one segment. `version` scopes it: a video's playlist
 * version, or a live stream's session ID, so a cached copy never outlives the
 * output it came from.
 */
export function segmentPath(playbackId: string, access: SegmentAccess, version: string, file: string): string {
  return `${segmentsPathPrefix(playbackId, access)}${encodeURIComponent(version)}/${encodeURIComponent(file)}`;
}

/** A live segment on this API, which proxies it from the live worker (token carried for signed streams). */
export function liveSegmentUrl(
  playbackId: string,
  access: SegmentAccess,
  sessionId: string,
  file: string,
  token?: string,
): string {
  return `${env.API_PUBLIC_URL}${segmentPath(playbackId, access, sessionId, file)}${tokenQuery(token)}`;
}
