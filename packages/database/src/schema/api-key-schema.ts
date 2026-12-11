import { relations, sql } from "drizzle-orm";
import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";

/**
 * Org-scoped API keys (Mux-style: a key belongs to the organization, not
 * to the user who created it). Only a SHA-256 hash of the secret is
 * stored; the plaintext is shown once, on creation.
 */
export const apiKeys = pgTable(
  "api_key",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("key")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Leading characters of the secret, safe to show so people can tell keys apart. */
    prefix: text("prefix").notNull(),
    /** Hex SHA-256 of the full secret. */
    hash: text("hash").notNull().unique(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    /**
     * What the key may do (`apps/api/src/auth/scopes.ts`): `admin` is everything an API key can do,
     * the rest one resource read or write. Keys made before scopes existed keep `admin`.
     */
    scopes: text("scopes")
      .array()
      .notNull()
      .default(sql`'{admin}'::text[]`),
    /** When the key stops authenticating on its own; null never. */
    expiresAt: timestamp("expires_at"),
    lastUsedAt: timestamp("last_used_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("api_key_orgId_idx").on(table.orgId), index("api_key_createdBy_idx").on(table.createdBy)],
);

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  organization: one(organization, {
    fields: [apiKeys.orgId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [apiKeys.createdBy],
    references: [user.id],
  }),
}));
