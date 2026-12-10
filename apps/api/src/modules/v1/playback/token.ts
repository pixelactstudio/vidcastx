import type { JWTPayload } from "jose";
import { env } from "@server/env";
import { SigningKeyService } from "@server/modules/v1/signing-keys/service";
import { decodeProtectedHeader, errors, jwtVerify, SignJWT } from "jose";

import { shareLinkAllows } from "./revocation";

/** `aud` claim of every playback token; keeps them useless as any other JWT. */
const PLAYBACK_AUDIENCE = "playback";
/** Tokens the API mints: HMAC with the server's secret. */
const SERVER_ALGORITHM = "HS256";
/** Tokens an organization's servers sign with one of its signing keys (`kid` names the key). */
const SIGNING_KEY_ALGORITHM = "RS256";

const encoder = new TextEncoder();
const secret = encoder.encode(env.PLAYBACK_SIGNING_SECRET);
/** The secret PLAYBACK_SIGNING_SECRET replaced, still accepted so a rotation has no outage (API-09). */
const previousSecret = env.PLAYBACK_SIGNING_SECRET_PREVIOUS
  ? encoder.encode(env.PLAYBACK_SIGNING_SECRET_PREVIOUS)
  : null;

/** What a token is checked against: the playback ID it must name, and the organization that owns it. */
export interface PlaybackTarget {
  playbackId: string;
  orgId: string;
}

/**
 * Mint a playback token for a `signed` playback ID: a JWT with `sub = playbackId`,
 * `aud = "playback"` and `exp = now + ttlSeconds`. `jti` ties it to a share link, which can be revoked.
 */
export async function signPlaybackToken(
  playbackId: string,
  ttlSeconds: number,
  now: Date = new Date(),
  options: { jti?: string } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAtSeconds = issuedAt + ttlSeconds;
  const jwt = new SignJWT({})
    .setProtectedHeader({ alg: SERVER_ALGORITHM })
    .setSubject(playbackId)
    .setAudience(PLAYBACK_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAtSeconds);
  if (options.jti !== undefined) jwt.setJti(options.jti);
  const token = await jwt.sign(secret);
  return { token, expiresAt: new Date(expiresAtSeconds * 1000) };
}

const claims = (playbackId: string) => ({ audience: PLAYBACK_AUDIENCE, subject: playbackId, requiredClaims: ["exp"] });

/** The claims of a token the API signed, with the current secret or the previous one; null for any other. */
async function verifyServerToken(token: string, playbackId: string): Promise<JWTPayload | null> {
  for (const key of previousSecret ? [secret, previousSecret] : [secret]) {
    try {
      const { payload } = await jwtVerify(token, key, { algorithms: [SERVER_ALGORITHM], ...claims(playbackId) });
      return payload;
    } catch (error) {
      // A bad, expired or foreign token is an expected client error, not a fault: try the next secret.
      if (!(error instanceof errors.JOSEError)) throw error;
    }
  }
  return null;
}

/** The claims of a token signed with signing key `kid` of the playback ID's own organization; null otherwise. */
async function verifySigningKeyToken(token: string, kid: string, target: PlaybackTarget): Promise<JWTPayload | null> {
  const key = await SigningKeyService.verificationKey(kid);
  if (!key || key.orgId !== target.orgId) return null;
  try {
    const { payload } = await jwtVerify(token, key.key, {
      algorithms: [SIGNING_KEY_ALGORITHM],
      ...claims(target.playbackId),
    });
    await SigningKeyService.touch(key.id);
    return payload;
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}

/** The `kid` header of a token, null when it has none, or undefined when it is not a JWT at all. */
function keyIdOf(token: string): string | null | undefined {
  try {
    const { kid } = decodeProtectedHeader(token);
    return typeof kid === "string" ? kid : null;
  } catch (error) {
    // jose reports a token it cannot even split or decode as a TypeError: a client's garbage, not a fault.
    if (error instanceof TypeError || error instanceof errors.JOSEError) return undefined;
    throw error;
  }
}

/**
 * When a valid token for exactly `target`'s playback ID expires, or `null` for any other token.
 * Valid means unexpired and either signed by this API (HS256, the current or previous secret) or by
 * one of the organization's signing keys (RS256, `kid` naming the key). A share link's token also
 * needs its link to be unrevoked. Segment URLs on a CDN never live longer than the returned time.
 */
export async function playbackTokenExpiry(token: string, target: PlaybackTarget): Promise<Date | null> {
  const kid = keyIdOf(token);
  if (kid === undefined) return null;
  const payload =
    kid === null ? await verifyServerToken(token, target.playbackId) : await verifySigningKeyToken(token, kid, target);
  if (payload?.exp === undefined) return null;
  if (!(await shareLinkAllows(payload.jti, target.playbackId))) return null;
  return new Date(payload.exp * 1000);
}

/** True only for a valid token for exactly this playback ID (see `playbackTokenExpiry`). */
export async function verifyPlaybackToken(token: string, target: PlaybackTarget): Promise<boolean> {
  return (await playbackTokenExpiry(token, target)) !== null;
}
