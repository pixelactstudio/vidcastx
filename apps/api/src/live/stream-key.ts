import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Stream keys.
 *
 * A stream key is `<live stream id>_<secret>`, for example
 * `ls_V1StGXR8Z5jdHi6BmyT2a_Xk3…` (the 21-character ID, an underscore, then a
 * 32-character secret). Both parts use only `[0-9A-Za-z]` after the `ls_`
 * prefix, so the key survives RTMP paths, SRT stream IDs and URL queries
 * unescaped, and the stream ID can be read without a database lookup.
 *
 * Only a SHA-256 of the secret is stored (`live_stream.stream_key_hash`). The
 * key is shown once, when the stream is created and when the key is reset.
 * Ingest (L2) receives the stream ID in the path (`live/<stream id>`) and the
 * secret separately, so the secret never appears in paths, logs or file
 * names; it checks them with `verifyStreamSecret`.
 */
const ALPHANUMERIC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const SECRET_LENGTH = 32;
const STREAM_ID = /^ls_[0-9A-Za-z]{21}$/;
const SECRET = new RegExp(`^[0-9A-Za-z]{${String(SECRET_LENGTH)}}$`);
const STREAM_KEY = new RegExp(`^(ls_[0-9A-Za-z]{21})_([0-9A-Za-z]{${String(SECRET_LENGTH)}})$`);

/** A uniformly random alphanumeric secret (rejection sampling, so no character is favoured). */
function randomSecret(): string {
  let secret = "";
  while (secret.length < SECRET_LENGTH) {
    for (const byte of randomBytes(SECRET_LENGTH)) {
      // 248 = 4 × 62: bytes at or above it would bias the first characters.
      if (byte < 248 && secret.length < SECRET_LENGTH) secret += ALPHANUMERIC[byte % ALPHANUMERIC.length];
    }
  }
  return secret;
}

export function hashStreamSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** A new stream key for `liveStreamId`, and the hash to store. */
export function generateStreamKey(liveStreamId: string): { streamKey: string; hash: string } {
  if (!STREAM_ID.test(liveStreamId)) throw new TypeError(`Not a live stream ID: ${liveStreamId}`);
  const secret = randomSecret();
  return { streamKey: `${liveStreamId}_${secret}`, hash: hashStreamSecret(secret) };
}

/** Split a stream key into its stream ID and secret, or null when it is not shaped like one. */
export function parseStreamKey(streamKey: string): { liveStreamId: string; secret: string } | null {
  const match = STREAM_KEY.exec(streamKey);
  if (!match?.[1] || !match[2]) return null;
  return { liveStreamId: match[1], secret: match[2] };
}

/** True when `secret` matches the stored hash. Constant-time over the digests. */
export function verifyStreamSecret(secret: string, storedHash: string): boolean {
  if (!SECRET.test(secret)) return false;
  const actual = Buffer.from(hashStreamSecret(secret), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
