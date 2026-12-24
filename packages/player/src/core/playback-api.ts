/** The playback ID shape the API accepts (`pb_` and letters or digits). */
export const PLAYBACK_ID_PATTERN = /^pb_[A-Za-z0-9]+$/;

/** Where the player calls the API for one video. */
export interface PlaybackEndpoints {
  /** `GET`: the playback metadata. */
  metadata: string;
  /** `POST`: counts a view. */
  views: string;
}

/**
 * The API's base URL without a trailing slash, so routes can be appended.
 * Accepts the API origin (`https://api.example.com`) with or without a path
 * prefix, and refuses anything that is not an absolute http(s) URL.
 */
export function normalizeApiUrl(apiUrl: string): string {
  const parsed = new URL(apiUrl.trim());
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new TypeError(`api-url must be an http(s) URL, got ${parsed.protocol}`);
  }
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString().replace(/\/+$/, "");
}

/**
 * Adds a playback token to a playback URL. Signed (private) videos need
 * `?token=`; the API carries it into every URL it hands out. Public videos
 * pass no token and the URL is returned unchanged.
 */
export function withPlaybackToken(url: string, token: string | null | undefined): string {
  if (!token) return url;
  const parsed = new URL(url);
  parsed.searchParams.set("token", token);
  return parsed.toString();
}

/** The API routes the player calls for `playbackId`, with the token when there is one. */
export function playbackEndpoints(apiUrl: string, playbackId: string, token?: string | null): PlaybackEndpoints {
  if (!PLAYBACK_ID_PATTERN.test(playbackId)) {
    throw new TypeError(`"${playbackId}" is not a playback ID (pb_…)`);
  }
  const base = `${normalizeApiUrl(apiUrl)}/api/v1/playback/${playbackId}`;
  return {
    metadata: withPlaybackToken(base, token),
    views: withPlaybackToken(`${base}/views`, token),
  };
}
