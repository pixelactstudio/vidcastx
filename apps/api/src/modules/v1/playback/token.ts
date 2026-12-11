import type { JWTPayload } from "jose";
import { env } from "@server/env";
import { SigningKeyService } from "@server/modules/v1/signing-keys/service";
import { decodeProtectedHeader, errors, jwtVerify, SignJWT } from "jose";

import { shareLinkAllows } from "./revocation";

/** What a `viewer` claim may hold; anything else names no viewer. */
const VIEWER_ID = /^[A-Za-z0-9_.:@-]{1,128}$/;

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
 * `viewer` names who watches (MKT-27): the player then records their progress under it.
 */
export async function signPlaybackToken(
  playbackId: string,
  ttlSeconds: number,
  now: Date = new Date(),
  options: { jti?: string; viewer?: string } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAtSeconds = issuedAt + ttlSeconds;
  const jwt = new SignJWT(options.viewer === undefined ? {} : { viewer: options.viewer })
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

/** The claims of a token the API signed, and whether the current secret (not the previous one) signed it. */
async function verifyServerToken(
  token: string,
  playbackId: string,
): Promise<{ payload: JWTPayload; current: boolean } | null> {
  const keys = previousSecret ? [secret, previousSecret] : [secret];
  for (const [index, key] of keys.entries()) {
    try {
      const { payload } = await jwtVerify(token, key, { algorithms: [SERVER_ALGORITHM], ...claims(playbackId) });
      return { payload, current: index === 0 };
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

/** A token that passed: when it expires, and the token a CDN edge can check for the same playback. */
export interface VerifiedPlaybackToken {
  expiresAt: Date;
  /**
   * What segment URLs carry when the CDN checks tokens at the edge (`PLAYBACK_CDN_EDGE_AUTH=token`).
   * The edge knows only `PLAYBACK_SIGNING_SECRET`, so a token signed with a signing key or the
   * previous secret is swapped for a server token with the same playback ID and expiry.
   */
  edgeToken: string;
}

/** The claims of a valid token for `target`, and whether the current server secret signed it. */
async function verifiedClaims(
  token: string,
  target: PlaybackTarget,
): Promise<{ payload: JWTPayload; current: boolean } | null> {
  const kid = keyIdOf(token);
  if (kid === undefined) return null;
  if (kid === null) return verifyServerToken(token, target.playbackId);
  const payload = await verifySigningKeyToken(token, kid, target);
  return payload ? { payload, current: false } : null;
}

/**
 * The verdict on a playback token for exactly `target`'s playback ID, or `null` when it does not play.
 * Valid means unexpired and either signed by this API (HS256, the current or previous secret) or by
 * one of the organization's signing keys (RS256, `kid` naming the key). A share link's token also
 * needs its link to be unrevoked. Segment URLs on a CDN never live longer than `expiresAt`.
 */
export async function verifyPlaybackGrant(
  token: string,
  target: PlaybackTarget,
  now: Date = new Date(),
): Promise<VerifiedPlaybackToken | null> {
  const verified = await verifiedClaims(token, target);
  const exp = verified?.payload.exp;
  if (!verified || exp === undefined) return null;
  if (!(await shareLinkAllows(verified.payload.jti, target.playbackId))) return null;
  const expiresAt = new Date(exp * 1000);
  if (verified.current) return { expiresAt, edgeToken: token };
  const remaining = Math.max(1, exp - Math.floor(now.getTime() / 1000));
  const { token: edgeToken } = await signPlaybackToken(target.playbackId, remaining, now);
  return { expiresAt, edgeToken };
}

/** When a valid token for exactly `target`'s playback ID expires, or `null` for any other (see `verifyPlaybackGrant`). */
export async function playbackTokenExpiry(token: string, target: PlaybackTarget): Promise<Date | null> {
  return (await verifyPlaybackGrant(token, target))?.expiresAt ?? null;
}

/** True only for a valid token for exactly this playback ID (see `verifyPlaybackGrant`). */
export async function verifyPlaybackToken(token: string, target: PlaybackTarget): Promise<boolean> {
  return (await playbackTokenExpiry(token, target)) !== null;
}

/**
 * The viewer a valid token for exactly `target`'s playback ID names in its `viewer` claim, or `null`
 * (no claim, or a token that does not play). Tokens an organization signs with its own signing key
 * can carry one too.
 */
export async function playbackTokenViewer(token: string, target: PlaybackTarget): Promise<string | null> {
  const verified = await verifiedClaims(token, target);
  if (!verified || !(await shareLinkAllows(verified.payload.jti, target.playbackId))) return null;
  const viewer = verified.payload.viewer;
  return typeof viewer === "string" && VIEWER_ID.test(viewer) ? viewer : null;
}
