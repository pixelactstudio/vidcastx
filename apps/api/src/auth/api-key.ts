import { createHash, randomBytes } from "node:crypto";

import { and, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { apiKeys } from "@vidcastx/database/schema/api-key-schema";

/** Every key starts with this, so a bearer token is recognisable as one. */
export const API_KEY_PREFIX = "vcx_live_";
/** Characters of the secret kept in clear (`prefix` column) to tell keys apart. */
const VISIBLE_LENGTH = API_KEY_PREFIX.length + 6;
/** `lastUsedAt` is written at most this often per key. */
const LAST_USED_THROTTLE_MS = 60_000;

export function hashApiKey(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** A new random secret plus the parts that get stored. */
export function generateApiKey(): { secret: string; prefix: string; hash: string } {
  const secret = `${API_KEY_PREFIX}${randomBytes(24).toString("base64url")}`;
  return { secret, prefix: secret.slice(0, VISIBLE_LENGTH), hash: hashApiKey(secret) };
}

/** The API key in `Authorization: Bearer …`, or null when there is none. */
export function readApiKey(headers: Headers): string | null {
  const header = headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token.startsWith(API_KEY_PREFIX) ? token : null;
}

/**
 * Look a secret up by its hash. Comparing digests in SQL is not a timing
 * oracle: an attacker cannot steer the hash of their guess. Revoked keys do
 * not authenticate. Touches `lastUsedAt` at most once a minute.
 */
export async function authenticateApiKey(secret: string): Promise<{ id: string; orgId: string } | null> {
  const [key] = await db
    .select({ id: apiKeys.id, orgId: apiKeys.orgId, lastUsedAt: apiKeys.lastUsedAt })
    .from(apiKeys)
    .where(and(eq(apiKeys.hash, hashApiKey(secret)), isNull(apiKeys.revokedAt)))
    .limit(1);
  if (!key) return null;

  const now = new Date();
  if (!key.lastUsedAt || now.getTime() - key.lastUsedAt.getTime() > LAST_USED_THROTTLE_MS) {
    await db.update(apiKeys).set({ lastUsedAt: now }).where(eq(apiKeys.id, key.id));
  }
  return { id: key.id, orgId: key.orgId };
}
