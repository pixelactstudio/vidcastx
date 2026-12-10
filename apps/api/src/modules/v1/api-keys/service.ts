import { generateApiKey } from "@server/auth/api-key";

import { and, desc, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { apiKeys } from "@vidcastx/database/schema/api-key-schema";
import { generateId } from "@vidcastx/database/utils/id";

const publicColumns = {
  id: apiKeys.id,
  name: apiKeys.name,
  prefix: apiKeys.prefix,
  lastUsedAt: apiKeys.lastUsedAt,
  revokedAt: apiKeys.revokedAt,
  createdAt: apiKeys.createdAt,
};

export const ApiKeyService = {
  /** Create a key for the org. The plaintext secret is returned here and never again. */
  async create(orgId: string, createdBy: string | null, name: string) {
    const { secret, prefix, hash } = generateApiKey();
    const [key] = await db
      .insert(apiKeys)
      .values({ id: generateId("key"), orgId, name, prefix, hash, createdBy })
      .returning(publicColumns);
    if (!key) throw new Error("Insert of API key returned no row");
    return { ...key, secret };
  },

  async list(orgId: string) {
    return db.select(publicColumns).from(apiKeys).where(eq(apiKeys.orgId, orgId)).orderBy(desc(apiKeys.createdAt));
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
