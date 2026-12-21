import type { CryptoKey } from "jose";
import { exportPKCS8, exportSPKI, generateKeyPair, importSPKI } from "jose";

import { and, desc, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";
import { playbackSigningKeys } from "@vidcastx/database/schema/playback-schema";
import { generateId } from "@vidcastx/database/utils/id";

const publicColumns = {
  id: playbackSigningKeys.id,
  name: playbackSigningKeys.name,
  algorithm: playbackSigningKeys.algorithm,
  publicKey: playbackSigningKeys.publicKey,
  lastUsedAt: playbackSigningKeys.lastUsedAt,
  revokedAt: playbackSigningKeys.revokedAt,
  createdAt: playbackSigningKeys.createdAt,
};

/** Keys as the API shows them, with the creator's name in place of their user ID. */
async function findKeys(orgId: string, id?: string) {
  const rows = await db
    .select({ ...publicColumns, creatorName: user.name })
    .from(playbackSigningKeys)
    .leftJoin(user, eq(user.id, playbackSigningKeys.createdBy))
    .where(
      and(eq(playbackSigningKeys.orgId, orgId), id === undefined ? undefined : eq(playbackSigningKeys.id, id)),
    )
    .orderBy(desc(playbackSigningKeys.createdAt));
  return rows.map(({ creatorName, ...key }) => ({
    ...key,
    createdBy: creatorName === null ? null : { name: creatorName },
  }));
}

/** A key ID as `generateId("skey")` makes them; anything else is never looked up. */
const KEY_ID = /^skey_[0-9A-Za-z]{21}$/;

/** How long a replica trusts a key it loaded; a revocation reaches every replica within this. */
const VERIFICATION_CACHE_MS = 30_000;
/** Most keys one replica keeps loaded. */
const VERIFICATION_CACHE_SIZE = 1000;
/** `lastUsedAt` is written at most this often per key. */
const LAST_USED_THROTTLE_MS = 60_000;

/** What playback needs to check a token signed with an organization's key. */
export interface VerificationKey {
  id: string;
  orgId: string;
  key: CryptoKey;
}

const verificationCache = new Map<string, { loadedAt: number; key: VerificationKey }>();
const lastTouched = new Map<string, number>();

async function loadVerificationKey(id: string): Promise<VerificationKey | null> {
  const [row] = await db
    .select({ id: playbackSigningKeys.id, orgId: playbackSigningKeys.orgId, publicKey: playbackSigningKeys.publicKey })
    .from(playbackSigningKeys)
    .where(and(eq(playbackSigningKeys.id, id), isNull(playbackSigningKeys.revokedAt)))
    .limit(1);
  if (!row) return null;
  return { id: row.id, orgId: row.orgId, key: await importSPKI(row.publicKey, "RS256") };
}

export const SigningKeyService = {
  /** Create an RS256 key pair for the org; the private key is returned here and never stored. */
  async create(orgId: string, createdBy: string | null, name: string) {
    const pair = await generateKeyPair("RS256", { extractable: true, modulusLength: 2048 });
    const [publicKey, privateKey] = await Promise.all([exportSPKI(pair.publicKey), exportPKCS8(pair.privateKey)]);
    const [created] = await db
      .insert(playbackSigningKeys)
      .values({ id: generateId("skey"), orgId, name, algorithm: "RS256", publicKey, createdBy })
      .returning({ id: playbackSigningKeys.id });
    const [key] = created ? await findKeys(orgId, created.id) : [];
    if (!key) throw new Error("Insert of playback signing key returned no row");
    return { ...key, privateKey };
  },

  async list(orgId: string) {
    return findKeys(orgId);
  },

  /** Revoke a key of the org: tokens it signed stop playing. Idempotent; false when the org has no such key. */
  async revoke(orgId: string, id: string): Promise<boolean> {
    const [key] = await db
      .select({ id: playbackSigningKeys.id })
      .from(playbackSigningKeys)
      .where(and(eq(playbackSigningKeys.id, id), eq(playbackSigningKeys.orgId, orgId)))
      .limit(1);
    if (!key) return false;
    await db
      .update(playbackSigningKeys)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(playbackSigningKeys.id, id),
          eq(playbackSigningKeys.orgId, orgId),
          isNull(playbackSigningKeys.revokedAt),
        ),
      );
    verificationCache.delete(id);
    return true;
  },

  /**
   * The public key a token's `kid` names, while the key exists and is not revoked; null otherwise.
   * Kept in memory for `VERIFICATION_CACHE_MS`, since every signed playback request checks one.
   */
  async verificationKey(id: string): Promise<VerificationKey | null> {
    if (!KEY_ID.test(id)) return null;
    const cached = verificationCache.get(id);
    if (cached && Date.now() - cached.loadedAt < VERIFICATION_CACHE_MS) return cached.key;
    verificationCache.delete(id);

    const key = await loadVerificationKey(id);
    if (!key) return null;
    if (verificationCache.size >= VERIFICATION_CACHE_SIZE) {
      const oldest = verificationCache.keys().next();
      if (!oldest.done) verificationCache.delete(oldest.value);
    }
    verificationCache.set(id, { loadedAt: Date.now(), key });
    return key;
  },

  /** Note that a token signed with `id` played; written at most once a minute per key and replica. */
  async touch(id: string): Promise<void> {
    const now = Date.now();
    const last = lastTouched.get(id);
    if (last !== undefined && now - last < LAST_USED_THROTTLE_MS) return;
    lastTouched.set(id, now);
    await db
      .update(playbackSigningKeys)
      .set({ lastUsedAt: new Date(now) })
      .where(eq(playbackSigningKeys.id, id));
  },
};
