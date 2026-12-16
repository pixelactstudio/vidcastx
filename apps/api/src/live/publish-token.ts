import { createHmac } from "node:crypto";
import { errors, jwtVerify, SignJWT } from "jose";

import { env } from "../env";

/**
 * Publish tokens: how a browser (or any WHIP client) goes live without the stream key.
 *
 * A publish token is a short-lived JWT with `sub = live stream ID` and
 * `aud = "live-publish"`. The WHIP client sends it to MediaMTX as
 * `Authorization: Bearer <token>`; MediaMTX hands it to
 * `POST /internal/live/auth` (field `token`, protocol `webrtc`), which checks it
 * with `verifyPublishToken`. It only allows publishing over WebRTC, to that
 * one stream: RTMP and SRT keep using the stream key.
 *
 * The `kv` claim binds the token to the stream key current when it was
 * minted, so resetting the key also voids every publish token handed out
 * before. It is an HMAC of the stored key hash, never the hash itself.
 *
 * Signed with a key derived from `PLAYBACK_SIGNING_SECRET` (no new secret for
 * self-hosters to set), domain-separated so a publish token and a playback
 * token can never be swapped for each other even before the audience check.
 */
const PUBLISH_AUDIENCE = "live-publish";
const ALGORITHM = "HS256";
const KEY_VERSION_LENGTH = 22;

let derivedKey: Buffer | undefined;

/**
 * Derived on first use, not at import: tools that load the routes without a
 * configured environment (the OpenAPI export) never sign anything.
 */
function signingKey(): Buffer {
  derivedKey ??= createHmac("sha256", env.PLAYBACK_SIGNING_SECRET).update("vidcastx:live-publish-token").digest();
  return derivedKey;
}

/** Default lifetime: enough to grant camera access and connect. A live session outlives its token. */
export const PUBLISH_TOKEN_DEFAULT_TTL_SECONDS = 5 * 60;

function keyVersion(streamKeyHash: string): string {
  return createHmac("sha256", signingKey()).update(streamKeyHash).digest("base64url").slice(0, KEY_VERSION_LENGTH);
}

/** Mint a publish token for `liveStreamId`, valid while its key stays `streamKeyHash`. */
export async function signPublishToken(
  liveStreamId: string,
  streamKeyHash: string,
  ttlSeconds: number,
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAtSeconds = issuedAt + ttlSeconds;
  const token = await new SignJWT({ kv: keyVersion(streamKeyHash) })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(liveStreamId)
    .setAudience(PUBLISH_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAtSeconds)
    .sign(signingKey());
  return { token, expiresAt: new Date(expiresAtSeconds * 1000) };
}

/** True only for an unexpired publish token signed by us for this stream and its current key. */
export async function verifyPublishToken(token: string, liveStreamId: string, streamKeyHash: string): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      algorithms: [ALGORITHM],
      audience: PUBLISH_AUDIENCE,
      subject: liveStreamId,
      requiredClaims: ["exp", "kv"],
    });
    return payload.kv === keyVersion(streamKeyHash);
  } catch (error) {
    // Bad, expired or foreign tokens are an expected client error, not a fault.
    if (error instanceof errors.JOSEError) return false;
    throw error;
  }
}
