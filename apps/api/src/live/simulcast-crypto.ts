import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** AES-256-GCM: a 32-byte key, a fresh 12-byte nonce per encryption, a 16-byte tag. */
const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** Prefix of every stored value, so the format can change later without guessing. */
const VERSION = "v1";

/** A stored stream key could not be decrypted: tampered with, bound to another target, or another encryption key. */
export class StreamKeyDecryptionError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "StreamKeyDecryptionError";
  }
}

/** Read `SIMULCAST_ENCRYPTION_KEY` (64 hex characters) into the 32-byte key. */
export function parseEncryptionKey(hex: string): Buffer {
  const key = Buffer.from(hex, "hex");
  if (key.length !== KEY_BYTES || key.toString("hex") !== hex.toLowerCase()) {
    throw new RangeError(`The simulcast encryption key must be ${String(KEY_BYTES * 2)} hex characters`);
  }
  return key;
}

/**
 * Encrypt a simulcast target's stream key. `targetId` is bound in as
 * additional data, so a value copied onto another target does not decrypt.
 * Returns `v1.<iv>.<tag>.<ciphertext>`, each part base64url.
 */
export function encryptStreamKey(streamKey: string, key: Buffer, targetId: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(targetId, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(streamKey, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv, tag, ciphertext]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".");
}

/** Decrypt what `encryptStreamKey` stored for `targetId`. Throws `StreamKeyDecryptionError` when it cannot. */
export function decryptStreamKey(stored: string, key: Buffer, targetId: string): string {
  const [version, iv, tag, ciphertext, ...rest] = stored.split(".");
  if (version !== VERSION || iv === undefined || tag === undefined || ciphertext === undefined || rest.length > 0) {
    throw new StreamKeyDecryptionError("Unknown stream key format");
  }
  const ivBytes = Buffer.from(iv, "base64url");
  const tagBytes = Buffer.from(tag, "base64url");
  if (ivBytes.length !== IV_BYTES || tagBytes.length !== TAG_BYTES) {
    throw new StreamKeyDecryptionError("Malformed stream key");
  }
  try {
    const decipher = createDecipheriv(ALGORITHM, key, ivBytes, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(targetId, "utf8"));
    decipher.setAuthTag(tagBytes);
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
  } catch (error) {
    // Node reports a failed authentication as a plain Error ("Unsupported state or unable to authenticate data").
    throw new StreamKeyDecryptionError("The stream key could not be decrypted", { cause: error });
  }
}

/**
 * Decrypt with the first of `keys` that opens the value: the current key first, then earlier ones
 * (LIVE-28). `keyIndex` says which; anything but 0 means the value should be encrypted again with
 * the current key. Throws `StreamKeyDecryptionError` when none does.
 */
export function decryptStreamKeyWithAny(
  stored: string,
  keys: readonly Buffer[],
  targetId: string,
): { streamKey: string; keyIndex: number } {
  let lastError = new StreamKeyDecryptionError("No encryption key to decrypt with");
  for (const [keyIndex, key] of keys.entries()) {
    try {
      return { streamKey: decryptStreamKey(stored, key, targetId), keyIndex };
    } catch (error) {
      if (!(error instanceof StreamKeyDecryptionError)) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

/**
 * The few characters of a stream key that may be shown: the last 4 of a key
 * of 16 characters or more, the last 2 of one of 8 or more, nothing of a
 * shorter one. Enough to tell keys apart, never enough to use one.
 */
export function streamKeyHint(streamKey: string): string {
  if (streamKey.length >= 16) return streamKey.slice(-4);
  if (streamKey.length >= 8) return streamKey.slice(-2);
  return "";
}
