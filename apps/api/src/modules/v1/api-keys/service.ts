import { generateApiKey } from "@server/auth/api-key";

import { and, desc, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { apiKeys } from "@vidcastx/database/schema/api-key-schema";
import { user } from "@vidcastx/database/schema/auth-schema";
import { generateId } from "@vidcastx/database/utils/id";

const publicColumns = {
  id: apiKeys.id,
  name: apiKeys.name,
  prefix: apiKeys.prefix,
  lastUsedAt: apiKeys.lastUsedAt,
  revokedAt: apiKeys.revokedAt,
  createdAt: apiKeys.createdAt,
};

/** A key as the API shows it, with its creator's name and email in place of their user ID. */
async function findKeys(orgId: string, id?: string) {
  const rows = await db
    .select({ ...publicColumns, creatorName: user.name, creatorEmail: user.email })
    .from(apiKeys)
    .leftJoin(user, eq(user.id, apiKeys.createdBy))
    .where(id === undefined ? eq(apiKeys.orgId, orgId) : and(eq(apiKeys.orgId, orgId), eq(apiKeys.id, id)))
    .orderBy(desc(apiKeys.createdAt));
  return rows.map(({ creatorName, creatorEmail, ...key }) => ({
    ...key,
    createdBy: creatorName !== null && creatorEmail !== null ? { name: creatorName, email: creatorEmail } : null,
  }));
}

export const ApiKeyService = {
  /** Create a key for the org. The plaintext secret is returned here and never again. */
  async create(orgId: string, createdBy: string | null, name: string) {
    const { secret, prefix, hash } = generateApiKey();
    const [key] = await db
      .insert(apiKeys)
      .values({ id: generateId("key"), orgId, name, prefix, hash, createdBy })
      .returning({ id: apiKeys.id });
    const [created] = key ? await findKeys(orgId, key.id) : [];
    if (!created) throw new Error("Insert of API key returned no row");
    return { ...created, secret };
  },

  async list(orgId: string) {
    return findKeys(orgId);
  },

  /** Rename a key of the org; null when the org has no such key. Revoked keys can be renamed too. */
  async rename(orgId: string, id: string, name: string) {
    const [renamed] = await db
      .update(apiKeys)
      .set({ name })
      .where(and(eq(apiKeys.id, id), eq(apiKeys.orgId, orgId)))
      .returning({ id: apiKeys.id });
    if (!renamed) return null;
    const [key] = await findKeys(orgId, renamed.id);
    return key ?? null;
  },

  /** Revoke a key of the org. Idempotent; false when the org has no such key. */
  async revoke(orgId: string, id: string): Promise<boolean> {
    const [key] = await db
      .select({ id: apiKeys.id })
      .from(apiKeys)
      .where(and(eq(apiKeys.id, id), eq(apiKeys.orgId, orgId)))
      .limit(1);
    if (!key) return false;
    await db
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.id, id), eq(apiKeys.orgId, orgId), isNull(apiKeys.revokedAt)));
    return true;
  },
};
