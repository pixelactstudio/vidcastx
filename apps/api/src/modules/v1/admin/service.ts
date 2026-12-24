import { auth } from "@server/auth/server";
import { isInstanceAdmin } from "@server/auth/session";
import { refreshOrganizationPlayback } from "@server/modules/v1/playback/organization-offline";

import { organizationsOnlyOwnedBy } from "@vidcastx/auth";
import { alias, and, count, desc, eq, ilike, inArray, isNull, or, sql, sum } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationDomains } from "@vidcastx/database/schema/access-schema";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";

export interface AdminPage {
  search?: string;
  limit?: number;
  offset?: number;
}

/** An action's outcome; `Code` lists the statuses it can fail with, so each route declares exactly those. */
type AdminResult<Code extends 404 | 409 = 404> = { ok: true } | { ok: false; code: Code; error: string };

const parentOrganization = alias(organization, "parent_organization");

function pattern(search: string): string {
  return `%${search.replaceAll(/[%_\\]/g, (char) => `\\${char}`)}%`;
}

async function revokeSessions(userId: string): Promise<void> {
  const context = await auth.$context;
  await context.internalAdapter.deleteUserSessions(userId);
}

/** The organizations a person belongs to, to note an administrator's action in each one's log. */
export async function organizationsOfUser(userId: string): Promise<string[]> {
  const rows = await db.select({ orgId: member.organizationId }).from(member).where(eq(member.userId, userId));
  return rows.map((row) => row.orgId);
}

async function orgTotals(orgIds: string[]) {
  if (orgIds.length === 0) {
    return { members: new Map<string, number>(), videos: new Map<string, number>(), bytes: new Map<string, number>() };
  }
  const [memberRows, videoRows, byteRows] = await Promise.all([
    db
      .select({ orgId: member.organizationId, total: count() })
      .from(member)
      .where(inArray(member.organizationId, orgIds))
      .groupBy(member.organizationId),
    db
      .select({ orgId: videos.orgId, total: count() })
      .from(videos)
      .where(and(inArray(videos.orgId, orgIds), isNull(videos.deletedAt)))
      .groupBy(videos.orgId),
    db
      .select({ orgId: videos.orgId, total: sum(assets.byteSize).mapWith(Number) })
      .from(assets)
      .innerJoin(videos, eq(videos.id, assets.videoId))
      .where(and(inArray(videos.orgId, orgIds), isNull(assets.deletedAt)))
      .groupBy(videos.orgId),
  ]);
  return {
    members: new Map(memberRows.map((row) => [row.orgId, row.total])),
    videos: new Map(videoRows.map((row) => [row.orgId, row.total])),
    bytes: new Map(byteRows.map((row) => [row.orgId, row.total])),
  };
}

export const AdminService = {
  /** The server's totals. */
  async stats() {
    const [[accounts], [organizations], [videoTotal], [bytes]] = await Promise.all([
      db.select({ total: count() }).from(user),
      db.select({ total: count() }).from(organization).where(isNull(organization.deletedAt)),
      db.select({ total: count() }).from(videos).where(isNull(videos.deletedAt)),
      db
        .select({ total: sum(assets.byteSize).mapWith(Number) })
        .from(assets)
        .where(isNull(assets.deletedAt)),
    ]);
    return {
      accounts: accounts?.total ?? 0,
      organizations: organizations?.total ?? 0,
      videos: videoTotal?.total ?? 0,
      storageBytes: bytes?.total ?? 0,
    };
  },

  /** Every organization's email domains, newest first; `search` matches the domain or the organization. */
  async listDomains(page: AdminPage) {
    const where = page.search
      ? or(ilike(organizationDomains.domain, pattern(page.search)), ilike(organization.name, pattern(page.search)))
      : undefined;
    const [rows, [totalRow]] = await Promise.all([
      db
        .select({
          id: organizationDomains.id,
          domain: organizationDomains.domain,
          verifiedAt: organizationDomains.verifiedAt,
          createdAt: organizationDomains.createdAt,
          organizationId: organization.id,
          organizationName: organization.name,
        })
        .from(organizationDomains)
        .innerJoin(organization, eq(organization.id, organizationDomains.orgId))
        .where(where)
        .orderBy(desc(organizationDomains.createdAt), desc(organizationDomains.id))
        .limit(page.limit ?? 50)
        .offset(page.offset ?? 0),
      db
        .select({ total: count() })
        .from(organizationDomains)
        .innerJoin(organization, eq(organization.id, organizationDomains.orgId))
        .where(where),
    ]);
    return {
      domains: rows.map((row) => ({
        id: row.id,
        domain: row.domain,
        verified: row.verifiedAt !== null,
        createdAt: row.createdAt,
        organization: { id: row.organizationId, name: row.organizationName },
      })),
      total: totalRow?.total ?? 0,
    };
  },

  /** Every account on the server, newest first, with how many organizations each belongs to (DATA-20). */
  async listUsers(page: AdminPage) {
    const where = page.search
      ? or(ilike(user.name, pattern(page.search)), ilike(user.email, pattern(page.search)))
      : undefined;
    const memberships = db
      .select({ userId: member.userId, total: count().as("total") })
      .from(member)
      .groupBy(member.userId)
      .as("memberships");
    const [rows, [totalRow]] = await Promise.all([
      db
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          emailVerified: user.emailVerified,
          twoFactorEnabled: user.twoFactorEnabled,
          banned: user.banned,
          banReason: user.banReason,
          deletedAt: user.deletedAt,
          createdAt: user.createdAt,
          organizationCount: sql<number>`coalesce(${memberships.total}, 0)`.mapWith(Number),
        })
        .from(user)
        .leftJoin(memberships, eq(memberships.userId, user.id))
        .where(where)
        .orderBy(desc(user.createdAt), desc(user.id))
        .limit(page.limit ?? 50)
        .offset(page.offset ?? 0),
      db.select({ total: count() }).from(user).where(where),
    ]);
    return {
      users: rows.map((row) => ({
        ...row,
        twoFactorEnabled: row.twoFactorEnabled === true,
        banned: row.banned === true,
        instanceAdmin: isInstanceAdmin(row),
      })),
      total: totalRow?.total ?? 0,
    };
  },

  async findUser(userId: string) {
    const [row] = await db
      .select({ id: user.id, name: user.name, email: user.email, emailVerified: user.emailVerified })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    return row;
  },

  /** Suspend an account: its sessions end and it cannot sign in until unbanned. */
  async ban(userId: string, reason: string | null): Promise<AdminResult> {
    const [row] = await db
      .update(user)
      .set({ banned: true, banReason: reason, banExpires: null })
      .where(eq(user.id, userId))
      .returning({ id: user.id });
    if (!row) return { ok: false, code: 404, error: "User not found" };
    await revokeSessions(userId);
    return { ok: true };
  },

  async unban(userId: string): Promise<AdminResult> {
    const [row] = await db
      .update(user)
      .set({ banned: false, banReason: null, banExpires: null })
      .where(eq(user.id, userId))
      .returning({ id: user.id });
    return row ? { ok: true } : { ok: false, code: 404, error: "User not found" };
  },

  /**
   * Schedule an account for deletion, as its owner would: the same grace
   * period and purge. Refused while it is the only owner of an organization.
   */
  async removeUser(userId: string): Promise<AdminResult<404 | 409>> {
    const stranded = await organizationsOnlyOwnedBy(userId);
    if (stranded.length > 0) {
      return {
        ok: false,
        code: 409,
        error: `This person is the only owner of ${stranded.join(", ")}. Delete those organizations or add an owner first.`,
      };
    }
    const [row] = await db
      .update(user)
      .set({ deletedAt: new Date() })
      .where(and(eq(user.id, userId), isNull(user.deletedAt)))
      .returning({ id: user.id });
    if (!row) return { ok: false, code: 404, error: "User not found or already scheduled for deletion" };
    await revokeSessions(userId);
    return { ok: true };
  },

  /** Every organization, newest first, with members, videos and the storage its videos use. */
  async listOrganizations(page: AdminPage) {
    const where = page.search
      ? or(ilike(organization.name, pattern(page.search)), ilike(organization.slug, pattern(page.search)))
      : undefined;
    const [rows, [totalRow]] = await Promise.all([
      db
        .select({
          id: organization.id,
          name: organization.name,
          slug: organization.slug,
          parentId: parentOrganization.id,
          parentName: parentOrganization.name,
          suspendedAt: organization.suspendedAt,
          suspendedReason: organization.suspendedReason,
          deletedAt: organization.deletedAt,
          createdAt: organization.createdAt,
        })
        .from(organization)
        .leftJoin(parentOrganization, eq(parentOrganization.id, organization.parentOrganizationId))
        .where(where)
        .orderBy(desc(organization.createdAt), desc(organization.id))
        .limit(page.limit ?? 50)
        .offset(page.offset ?? 0),
      db.select({ total: count() }).from(organization).where(where),
    ]);
    const totals = await orgTotals(rows.map((row) => row.id));
    return {
      organizations: rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        parent: row.parentId && row.parentName ? { id: row.parentId, name: row.parentName } : null,
        suspended: row.suspendedAt !== null,
        suspendedReason: row.suspendedReason,
        deletedAt: row.deletedAt,
        memberCount: totals.members.get(row.id) ?? 0,
        videoCount: totals.videos.get(row.id) ?? 0,
        storageBytes: totals.bytes.get(row.id) ?? 0,
        createdAt: row.createdAt,
      })),
      total: totalRow?.total ?? 0,
    };
  },

  async findOrganization(orgId: string) {
    const [row] = await db
      .select({ id: organization.id, name: organization.name, deletedAt: organization.deletedAt })
      .from(organization)
      .where(eq(organization.id, orgId))
      .limit(1);
    return row;
  },

  /** Suspend or lift: nobody can use it and its videos and live streams do not play while suspended. */
  async setSuspended(orgId: string, suspended: boolean, reason: string | null): Promise<AdminResult> {
    const [row] = await db
      .update(organization)
      .set(
        suspended ? { suspendedAt: new Date(), suspendedReason: reason } : { suspendedAt: null, suspendedReason: null },
      )
      .where(eq(organization.id, orgId))
      .returning({ id: organization.id });
    if (!row) return { ok: false, code: 404, error: "Organization not found" };
    await refreshOrganizationPlayback(orgId);
    return { ok: true };
  },

  /** Schedule an organization for deletion, as its owner would. */
  async removeOrganization(orgId: string): Promise<AdminResult> {
    const [row] = await db
      .update(organization)
      .set({ deletedAt: new Date() })
      .where(and(eq(organization.id, orgId), isNull(organization.deletedAt)))
      .returning({ id: organization.id });
    if (!row) return { ok: false, code: 404, error: "Organization not found or already scheduled for deletion" };
    await refreshOrganizationPlayback(orgId);
    return { ok: true };
  },
};
