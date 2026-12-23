import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { aiJobs } from "./ai-schema";
import { videos } from "./video-schema";
import { webhooks } from "./webhook-schema";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  deletedAt: timestamp("deleted_at"),
  lastActiveOrganizationId: text("last_active_organization_id").references(() => organization.id, {
    onDelete: "set null",
  }),
  // Better Auth's twoFactor plugin: on once the user confirmed a TOTP code.
  twoFactorEnabled: boolean("two_factor_enabled").default(false),
  // Better Auth's admin plugin. `role` is the instance role ("user"); instance
  // administrators are named by INSTANCE_ADMIN_EMAILS instead. A banned user
  // cannot sign in until `banExpires` (null: for good).
  role: text("role"),
  banned: boolean("banned").default(false),
  banReason: text("ban_reason"),
  banExpires: timestamp("ban_expires"),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    /** ISO 3166 code of where the session was created from, when the proxy in front names it. */
    country: text("country"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    activeOrganizationId: text("active_organization_id"),
    // Better Auth's admin plugin: the administrator acting as this user, if any.
    impersonatedBy: text("impersonated_by"),
  },
  (table) => [
    index("session_userId_idx").on(table.userId),
    // The retention job removes sessions past their expiry.
    index("session_expiresAt_idx").on(table.expiresAt),
  ],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("verification_identifier_idx").on(table.identifier),
    index("verification_expiresAt_idx").on(table.expiresAt),
  ],
);

export const organization = pgTable(
  "organization",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    logo: text("logo"),
    createdAt: timestamp("created_at").notNull(),
    metadata: text("metadata"),
    deletedAt: timestamp("deleted_at"),
    /** Set by an instance administrator: nobody can use the organization or play its videos until it is lifted. */
    suspendedAt: timestamp("suspended_at"),
    suspendedReason: text("suspended_reason"),
    /**
     * The organization that created this one (a sub-organization). Owners
     * and admins of the parent act in it as admins, and the parent's API
     * keys reach it. One level only: a child has no children.
     */
    parentOrganizationId: text("parent_organization_id").references((): AnyPgColumn => organization.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("organization_parentOrganizationId_idx").on(table.parentOrganizationId)],
);

export const member = pgTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").default("member").notNull(),
    createdAt: timestamp("created_at").notNull(),
    /**
     * A member or viewer limited to the folders in `member_folder_access`
     * (and the folders inside them). Kept apart from the grants, so deleting
     * the last granted folder leaves an empty library, never the whole one.
     */
    folderRestricted: boolean("folder_restricted").default(false).notNull(),
  },
  (table) => [
    index("member_organizationId_idx").on(table.organizationId),
    index("member_userId_idx").on(table.userId),
    // One membership per person and organization, even when accept is clicked twice.
    uniqueIndex("member_organizationId_userId_uidx").on(table.organizationId, table.userId),
  ],
);

export const invitation = pgTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    /** Folders the invited member or viewer is limited to on accepting, comma separated. Null: the whole library. */
    folderIds: text("folder_ids"),
    status: text("status").default("pending").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [
    index("invitation_organizationId_idx").on(table.organizationId),
    index("invitation_email_idx").on(table.email),
    index("invitation_inviterId_idx").on(table.inviterId),
    // The retention job removes invitations past their expiry.
    index("invitation_expiresAt_idx").on(table.expiresAt),
    // One pending invitation per address and organization (Better Auth
    // stores invited addresses in lower case); expired ones are cancelled
    // before an address is invited again.
    uniqueIndex("invitation_pending_organizationId_email_uidx")
      .on(table.organizationId, table.email)
      .where(sql`${table.status} = 'pending'`),
  ],
);

/** Better Auth's twoFactor plugin: one TOTP secret and the hashed backup codes per user. */
export const twoFactor = pgTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: boolean("verified").default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: timestamp("locked_until"),
  },
  (table) => [index("twoFactor_secret_idx").on(table.secret), index("twoFactor_userId_idx").on(table.userId)],
);

export const userRelations = relations(user, ({ one, many }) => ({
  organization: one(organization, {
    fields: [user.lastActiveOrganizationId],
    references: [organization.id],
  }),
  sessions: many(session),
  accounts: many(account),
  members: many(member),
  invitations: many(invitation),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const organizationRelations = relations(organization, ({ many }) => ({
  users: many(user),
  members: many(member),
  invitations: many(invitation),

  videos: many(videos),
  webhooks: many(webhooks),
  aiJobs: many(aiJobs),
}));

export const memberRelations = relations(member, ({ one }) => ({
  organization: one(organization, {
    fields: [member.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [member.userId],
    references: [user.id],
  }),
}));

export const invitationRelations = relations(invitation, ({ one }) => ({
  organization: one(organization, {
    fields: [invitation.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [invitation.inviterId],
    references: [user.id],
  }),
}));
