import { env } from "@server/env";
import { decryptStreamKey, encryptStreamKey, parseEncryptionKey } from "@server/live/simulcast-crypto";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videoHlsKeys } from "@vidcastx/database/schema/media-schema";

/**
 * The AES-128 keys of encrypted ladders (MKT-04) at rest. With
 * `DATA_ENCRYPTION_KEY` set a key is stored AES-256-GCM sealed, bound to
 * its video; without it, as hex. Both forms are read.
 */
const SEALED_PREFIX = "v1.";
const HEX_KEY = /^[0-9a-f]{32}$/;

function dataKey(): Buffer | null {
  return env.DATA_ENCRYPTION_KEY ? parseEncryptionKey(env.DATA_ENCRYPTION_KEY) : null;
}

/** The value to store for the hex key of `videoId`'s ladder. */
export function sealHlsKey(keyHex: string, videoId: string): string {
  const key = dataKey();
  return key ? encryptStreamKey(keyHex, key, videoId) : keyHex;
}

/** The hex key a stored value holds. Throws when it is sealed and the data key is missing or wrong. */
export function openHlsKey(stored: string, videoId: string): string {
  if (!stored.startsWith(SEALED_PREFIX)) return stored;
  const key = dataKey();
  if (!key) throw new Error(`The HLS key of ${videoId} is sealed but DATA_ENCRYPTION_KEY is not set`);
  return decryptStreamKey(stored, key, videoId);
}

/** The 16 bytes a player decrypts `videoId`'s segments with, or null when the video has no key. */
export async function hlsKeyBytes(videoId: string): Promise<Uint8Array | null> {
  const [row] = await db
    .select({ sealedKey: videoHlsKeys.sealedKey })
    .from(videoHlsKeys)
    .where(eq(videoHlsKeys.videoId, videoId));
  if (!row) return null;
  const hex = openHlsKey(row.sealedKey, videoId);
  if (!HEX_KEY.test(hex)) throw new Error(`The HLS key of ${videoId} is not 16 bytes of hex`);
  return Uint8Array.from(Buffer.from(hex, "hex"));
}
