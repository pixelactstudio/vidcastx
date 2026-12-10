import { env } from "@server/env";
import { errors, jwtVerify, SignJWT } from "jose";

/** `aud` claim of every playback token; keeps them useless as any other JWT. */
const PLAYBACK_AUDIENCE = "playback";
const ALGORITHM = "HS256";

const secret = new TextEncoder().encode(env.PLAYBACK_SIGNING_SECRET);

/**
 * Mint a playback token for a `signed` video: a JWT with
 * `sub = playbackId`, `aud = "playback"` and `exp = now + ttlSeconds`, and with `viewer` when given.
 */
export async function signPlaybackToken(
  playbackId: string,
  ttlSeconds: number,
  now: Date = new Date(),
  viewer?: string,
): Promise<{ token: string; expiresAt: Date }> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAtSeconds = issuedAt + ttlSeconds;
  // `viewer` names who watches (MKT-27): the player then records their progress under it.
  const token = await new SignJWT(viewer === undefined ? {} : { viewer })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(playbackId)
    .setAudience(PLAYBACK_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAtSeconds)
    .sign(secret);
  return { token, expiresAt: new Date(expiresAtSeconds * 1000) };
}

/**
 * When an unexpired token signed by us for exactly this playback ID expires, or `null` for any
 * other token. Segment URLs on a CDN never live longer than this.
 */
export async function playbackTokenExpiry(token: string, playbackId: string): Promise<Date | null> {
  return (await verifiedClaims(token, playbackId))?.expiresAt ?? null;
}

/** The viewer an unexpired token of ours for this playback ID names, or `null` (none, or a bad token). */
export async function playbackTokenViewer(token: string, playbackId: string): Promise<string | null> {
  return (await verifiedClaims(token, playbackId))?.viewer ?? null;
}

async function verifiedClaims(
  token: string,
  playbackId: string,
): Promise<{ expiresAt: Date; viewer: string | null } | null> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: [ALGORITHM],
      audience: PLAYBACK_AUDIENCE,
      subject: playbackId,
      requiredClaims: ["exp"],
    });
    if (payload.exp === undefined) return null;
    const viewer = typeof payload.viewer === "string" ? payload.viewer : null;
    return { expiresAt: new Date(payload.exp * 1000), viewer };
  } catch (error) {
    // Bad, expired or foreign tokens are an expected client error, not a fault.
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}

/** True only for an unexpired token signed by us for exactly this playback ID. */
export async function verifyPlaybackToken(token: string, playbackId: string): Promise<boolean> {
  return (await playbackTokenExpiry(token, playbackId)) !== null;
}
