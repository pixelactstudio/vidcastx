import { createHmac } from "node:crypto";

/**
 * ICE servers for WebRTC clients (WHIP publishers now, WHEP viewers later).
 *
 * Without TURN, a browser reaches MediaMTX directly on its WebRTC UDP port,
 * which is enough unless the browser sits behind a strict NAT or a firewall
 * that blocks UDP. For those, an install can run a TURN server (the `turn`
 * compose profile runs coturn) and list it in `LIVE_TURN_URLS`.
 *
 * With `LIVE_TURN_SECRET` (coturn's `static-auth-secret`), every client gets
 * its own time-limited credentials, following the TURN REST API convention
 * coturn implements: the user name is `<expiry unix time>:<label>` and the
 * password is base64(HMAC-SHA1(secret, user name)). Nothing is stored, and a
 * leaked credential expires by itself.
 */

/** One entry of `RTCConfiguration.iceServers`. */
export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface IceServerSettings {
  /** `stun:`, `turn:` and `turns:` URLs. Empty: no ICE servers. */
  urls: readonly string[];
  /** coturn's `static-auth-secret`. Unset: the servers are listed without credentials (STUN, or an open TURN). */
  secret: string | undefined;
}

/** Split `LIVE_TURN_URLS` (comma-separated) into URLs, dropping blanks. */
export function parseIceServerUrls(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((url) => url.trim())
    .filter((url) => url !== "");
}

/** True when every URL is a STUN or TURN URL. */
export function isIceServerUrl(url: string): boolean {
  return /^(stun|stuns|turn|turns):[^\s]+$/.test(url);
}

/** The ICE servers to hand a client, with credentials that expire after `ttlSeconds`. */
export function iceServersFor(
  settings: IceServerSettings,
  label: string,
  ttlSeconds: number,
  now: Date = new Date(),
): IceServer[] {
  if (settings.urls.length === 0) return [];
  const urls = [...settings.urls];
  if (settings.secret === undefined) return [{ urls }];

  const expiresAt = Math.floor(now.getTime() / 1000) + ttlSeconds;
  const username = `${String(expiresAt)}:${label}`;
  const credential = createHmac("sha1", settings.secret).update(username).digest("base64");
  return [{ urls, username, credential }];
}
