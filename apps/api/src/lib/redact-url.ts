/** Shown in place of a secret in the logs. */
const REDACTED = "[redacted]";

/**
 * Paths whose next segment is a credential: Better Auth's password-reset link and the
 * direct-upload URL handed to browsers (`/api/v1/direct-uploads/<token>/...`).
 */
const TOKEN_SEGMENT_PATHS = ["/api/auth/reset-password/", "/api/v1/direct-uploads/"];

function redactPath(pathname: string): string {
  for (const prefix of TOKEN_SEGMENT_PATHS) {
    if (!pathname.startsWith(prefix)) continue;
    const rest = pathname.slice(prefix.length);
    const slash = rest.indexOf("/");
    return `${prefix}${REDACTED}${slash === -1 ? "" : rest.slice(slash)}`;
  }
  return pathname;
}

/**
 * A URL as it may be logged: the path, with token path segments replaced and every query value
 * hidden (`?token=[redacted]`). Query names stay, so a log line still says what was asked.
 * Verification links, playback tokens and upload tokens travel in URLs, so a raw URL is a secret.
 */
export function redactUrl(raw: string): string {
  if (!URL.canParse(raw, "http://localhost")) return REDACTED;
  const url = new URL(raw, "http://localhost");
  const names = [...new Set(url.searchParams.keys())];
  const query = names.length > 0 ? `?${names.map((name) => `${encodeURIComponent(name)}=${REDACTED}`).join("&")}` : "";
  return `${redactPath(url.pathname)}${query}`;
}

/** Only the origin of a Referer: the page path and query can carry a viewer's token. */
export function redactReferrer(raw: string | null): string | undefined {
  if (!raw || !URL.canParse(raw)) return undefined;
  const { origin } = new URL(raw);
  return origin === "null" ? undefined : origin;
}
