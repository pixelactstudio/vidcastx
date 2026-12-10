import { relations, sql } from "drizzle-orm";
import { index, pgEnum, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";
import { folders } from "./folder-schema";

/**
 * Folders one member or viewer of an organization is limited to, when their
 * `member.folderRestricted` is set: they see only these folders (and the
 * folders inside them) and the videos in them; with no row left, nothing.
 * Owners and admins are never limited.
 */
export const memberFolderAccess = pgTable(
  "member_folder_access",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("fga")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    folderId: text("folder_id")
      .notNull()
      .references(() => folders.id, { onDelete: "cascade" }),
    grantedBy: text("granted_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("member_folder_access_orgId_userId_folderId_uidx").on(table.orgId, table.userId, table.folderId),
    index("member_folder_access_userId_idx").on(table.userId),
    index("member_folder_access_folderId_idx").on(table.folderId),
    index("member_folder_access_grantedBy_idx").on(table.grantedBy),
  ],
);

/** The role someone joins with when their verified address is at an organization's domain. */
export const autoJoinRoleEnum = pgEnum("auto_join_role", ["viewer", "member"]);

/**
 * Email domains an organization claims. Once verified (a DNS TXT record, or
 * an instance administrator), people who sign up with a verified address at
 * the domain join the organization with `autoJoinRole`. A domain can be
 * verified by one organization only.
 */
export const organizationDomains = pgTable(
  "organization_domain",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("dom")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Lower case, no leading `@`, e.g. `example.com`. */
    domain: text("domain").notNull(),
    /** Value of the TXT record that proves the organization controls the domain. */
    verificationToken: text("verification_token").notNull(),
    verifiedAt: timestamp("verified_at"),
    autoJoinRole: autoJoinRoleEnum("auto_join_role").notNull().default("member"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("organization_domain_orgId_domain_uidx").on(table.orgId, table.domain),
    // One organization per verified domain; also the auto-join lookup.
    uniqueIndex("organization_domain_verified_domain_uidx")
      .on(table.domain)
      .where(sql`${table.verifiedAt} IS NOT NULL`),
    index("organization_domain_createdBy_idx").on(table.createdBy),
  ],
);

export const memberFolderAccessRelations = relations(memberFolderAccess, ({ one }) => ({
  organization: one(organization, { fields: [memberFolderAccess.orgId], references: [organization.id] }),
  user: one(user, { fields: [memberFolderAccess.userId], references: [user.id] }),
  folder: one(folders, { fields: [memberFolderAccess.folderId], references: [folders.id] }),
}));

export const organizationDomainsRelations = relations(organizationDomains, ({ one }) => ({
  organization: one(organization, { fields: [organizationDomains.orgId], references: [organization.id] }),
}));
