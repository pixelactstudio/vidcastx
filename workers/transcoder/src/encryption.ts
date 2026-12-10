import { randomBytes } from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";

/**
 * The key URI FFmpeg writes into encrypted playlists (MKT-04). It names no
 * file: the API swaps it for its key route, which checks the viewer's
 * playback token, so the key is never in the bucket.
 */
export const HLS_KEY_URI = "vidcastx-key";

/** One video's AES-128 key: the bytes as hex for the API, and FFmpeg's key info file. */
export interface HlsKey {
  keyHex: string;
  /** Pass as `-hls_key_info_file`. */
  infoPath: string;
}

/** The key info file FFmpeg reads: the key URI for playlists, the key file's path, and the IV. */
export function keyInfoText(keyPath: string, ivHex: string): string {
  return `${HLS_KEY_URI}\n${keyPath}\n${ivHex}\n`;
}

/** A fresh random key and IV, written into the job's workspace (deleted with it). */
export async function createHlsKey(workspace: string): Promise<HlsKey> {
  const key = randomBytes(16);
  const keyPath = path.join(workspace, "hls.key");
  const infoPath = path.join(workspace, "hls.keyinfo");
  await fsp.writeFile(keyPath, key, { mode: 0o600 });
  await fsp.writeFile(infoPath, keyInfoText(keyPath, randomBytes(16).toString("hex")), { mode: 0o600 });
  return { keyHex: key.toString("hex"), infoPath };
}
