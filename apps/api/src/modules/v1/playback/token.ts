import { env } from "@server/env";
import { errors, jwtVerify, SignJWT } from "jose";

/** `aud` claim of every playback token; keeps them useless as any other JWT. */
const PLAYBACK_AUDIENCE = "playback";
const ALGORITHM = "HS256";

const secret = new TextEncoder().encode(env.PLAYBACK_SIGNING_SECRET);

/**
 * Mint a playback token for a `signed` video: a JWT with
 * `sub = playbackId`, `aud = "playback"` and `exp = now + ttlSeconds`.
 */
export async function signPlaybackToken(
  playbackId: string,
  ttlSeconds: number,
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAtSeconds = issuedAt + ttlSeconds;
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(playbackId)
    .setAudience(PLAYBACK_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAtSeconds)
    .sign(secret);
  return { token, expiresAt: new Date(expiresAtSeconds * 1000) };
}

/** True only for an unexpired token signed by us for exactly this playback ID. */
export async function verifyPlaybackToken(token: string, playbackId: string): Promise<boolean> {
  try {
    await jwtVerify(token, secret, {
      algorithms: [ALGORITHM],
      audience: PLAYBACK_AUDIENCE,
      subject: playbackId,
    });
    return true;
  } catch (error) {
    // Bad, expired or foreign tokens are an expected client error, not a fault.
    if (error instanceof errors.JOSEError) return false;
    throw error;
  }
}
