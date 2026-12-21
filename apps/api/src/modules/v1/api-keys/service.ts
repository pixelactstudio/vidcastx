import type { ApiKeyScope } from "@server/auth/scopes";
import { generateApiKey } from "@server/auth/api-key";
import { parseOrgRole } from "@server/auth/principal";
import { FULL_ACCESS, parseScopes } from "@server/auth/scopes";

import { and, desc, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { apiKeys } from "@vidcastx/database/schema/api-key-schema";
import { member, user } from "@vidcastx/database/schema/auth-schema";
import { generateId } from "@vidcastx/database/utils/id";

const publicColumns = {
  id: apiKeys.id,
  name: apiKeys.name,
  prefix: apiKeys.prefix,
  scopes: apiKeys.scopes,
  expiresAt: apiKeys.expiresAt,
  lastUsedAt: apiKeys.lastUsedAt,
  revokedAt: apiKeys.revokedAt,
  createdAt: apiKeys.createdAt,
};

/**
 * `owner` while the key's creator is an owner of the organization; `service` for every other key
 * (made by an admin, or by someone who has since left or changed role). A label only: what a key
 * may do is set by its scopes.
 */
function keyType(creatorRole: string | null): "owner" | "service" {
  return creatorRole !== null && parseOrgRole(creatorRole) === "owner" ? "owner" : "service";
}

/** A key as the API shows it, with its creator's name and email in place of their user ID. */
async function findKeys(orgId: string, id?: string) {
  const rows = await db
    .select({ ...publicColumns, creatorName: user.name, creatorEmail: user.email, creatorRole: member.role })
    .from(apiKeys)
    .leftJoin(user, eq(user.id, apiKeys.createdBy))
    .leftJoin(member, and(eq(member.userId, apiKeys.createdBy), eq(member.organizationId, apiKeys.orgId)))
    .where(id === undefined ? eq(apiKeys.orgId, orgId) : and(eq(apiKeys.orgId, orgId), eq(apiKeys.id, id)))
    .orderBy(desc(apiKeys.createdAt));
  return rows.map(({ creatorName, creatorEmail, creatorRole, scopes, ...key }) => ({
    ...key,
    type: keyType(creatorRole),
    scopes: parseScopes(scopes),
    createdBy: creatorName !== null && creatorEmail !== null ? { name: creatorName, email: creatorEmail } : null,
  }));
}

/** What a new key gets: a name, and optionally narrower scopes and an expiry. */
export interface NewApiKey {
  name: string;
  scopes?: readonly ApiKeyScope[];
  expiresAt?: Date;
}

/** What `PATCH /v1/api-keys/:id` may change. */
export interface ApiKeyPatch {
  name?: string;
  scopes?: readonly ApiKeyScope[];
}

/** `admin` already covers every other scope: store it alone so the list reads plainly. */
function normalizeScopes(scopes: readonly ApiKeyScope[]): ApiKeyScope[] {
  return scopes.includes("admin") ? ["admin"] : [...new Set(scopes)];
}

export const ApiKeyService = {
  /** Create a key for the org. The plaintext secret is returned here and never again. */
  async create(orgId: string, createdBy: string | null, input: NewApiKey) {
    const { secret, prefix, hash } = generateApiKey();
    const [key] = await db
      .insert(apiKeys)
      .values({
        id: generateId("key"),
        orgId,
        name: input.name,
        prefix,
        hash,
        createdBy,
        scopes: normalizeScopes(input.scopes ?? FULL_ACCESS),
        expiresAt: input.expiresAt ?? null,
      })
      .returning({ id: apiKeys.id });
    const [created] = key ? await findKeys(orgId, key.id) : [];
    if (!created) throw new Error("Insert of API key returned no row");
    return { ...created, secret };
  },

  async list(orgId: string) {
    return findKeys(orgId);
  },

  /**
   * Rename a key of the org or change its scopes; null when the org has no such key. Revoked keys can
   * be renamed too. A scope change applies to the key's next request.
   */
  async update(orgId: string, id: string, patch: ApiKeyPatch) {
    const [renamed] = await db
      .update(apiKeys)
      .set({
        ...(patch.name === undefined ? {} : { name: patch.name }),
        ...(patch.scopes === undefined ? {} : { scopes: normalizeScopes(patch.scopes) }),
      })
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
