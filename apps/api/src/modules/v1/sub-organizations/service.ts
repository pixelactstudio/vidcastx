import { refreshOrganizationPlayback } from "@server/modules/v1/playback/organization-offline";

import { and, count, desc, eq, inArray, isNotNull, isNull, ne } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization } from "@vidcastx/database/schema/auth-schema";
import { organizationUsageDaily } from "@vidcastx/database/schema/usage-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";

type ChildResult<T> = { ok: true; value: T } | { ok: false; code: 400 | 404 | 409; error: string };

const SLUG_TAKEN = "That slug is taken; choose another";

const CHILD_COLUMNS = {
  id: organization.id,
  name: organization.name,
  slug: organization.slug,
  logo: organization.logo,
  suspendedAt: organization.suspendedAt,
  createdAt: organization.createdAt,
};

async function slugTaken(slug: string, exceptId?: string): Promise<boolean> {
  const [row] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(and(eq(organization.slug, slug), exceptId ? ne(organization.id, exceptId) : undefined))
    .limit(1);
  return row !== undefined;
}

interface ChildRow {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  suspendedAt: Date | null;
  createdAt: Date;
}

async function memberCounts(orgIds: string[]): Promise<Map<string, number>> {
  if (orgIds.length === 0) return new Map();
  const rows = await db
    .select({ orgId: member.organizationId, total: count() })
    .from(member)
    .where(inArray(member.organizationId, orgIds))
    .groupBy(member.organizationId);
  return new Map(rows.map((row) => [row.orgId, row.total]));
}

async function videoCounts(orgIds: string[]): Promise<Map<string, number>> {
  if (orgIds.length === 0) return new Map();
  const rows = await db
    .select({ orgId: videos.orgId, total: count() })
    .from(videos)
    .where(and(inArray(videos.orgId, orgIds), isNull(videos.deletedAt)))
    .groupBy(videos.orgId);
  return new Map(rows.map((row) => [row.orgId, row.total]));
}

/** Each organization's latest hourly storage measurement. */
async function storageBytes(orgIds: string[]): Promise<Map<string, number | null>> {
  if (orgIds.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([organizationUsageDaily.orgId], {
      orgId: organizationUsageDaily.orgId,
      bytes: organizationUsageDaily.storageBytes,
    })
    .from(organizationUsageDaily)
    .where(and(inArray(organizationUsageDaily.orgId, orgIds), isNotNull(organizationUsageDaily.storageBytes)))
    .orderBy(organizationUsageDaily.orgId, desc(organizationUsageDaily.day));
  return new Map(rows.map((row) => [row.orgId, row.bytes]));
}

async function presentChildren(rows: ChildRow[]) {
  const ids = rows.map((row) => row.id);
  const [members, videoTotals, storage] = await Promise.all([memberCounts(ids), videoCounts(ids), storageBytes(ids)]);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    logo: row.logo,
    suspended: row.suspendedAt !== null,
    memberCount: members.get(row.id) ?? 0,
    videoCount: videoTotals.get(row.id) ?? 0,
    storageBytes: storage.get(row.id) ?? null,
    createdAt: row.createdAt,
  }));
}

function childRows(parentId: string, childId?: string): Promise<ChildRow[]> {
  return db
    .select(CHILD_COLUMNS)
    .from(organization)
    .where(
      and(
        eq(organization.parentOrganizationId, parentId),
        isNull(organization.deletedAt),
        childId ? eq(organization.id, childId) : undefined,
      ),
    )
    .orderBy(desc(organization.createdAt));
}

export type ChildOrganization = Awaited<ReturnType<typeof presentChildren>>[number];

export const SubOrganizationService = {
  /** The live children of `parentId`, newest first (MKT-21). */
  async list(parentId: string): Promise<ChildOrganization[]> {
    return presentChildren(await childRows(parentId));
  },

  async get(parentId: string, childId: string): Promise<ChildOrganization | undefined> {
    const [child] = await presentChildren(await childRows(parentId, childId));
    return child;
  },

  /**
   * Create a child of `parentId`. Children have no children of their own.
   * A person creating it becomes its owner, so they can invite people to it;
   * the parent's other owners and admins act in it as admins.
   */
  async create(
    parentId: string,
    data: { name: string; slug: string },
    creatorUserId: string | null,
  ): Promise<ChildResult<ChildOrganization>> {
    const [parent] = await db
      .select({ parentId: organization.parentOrganizationId })
      .from(organization)
      .where(eq(organization.id, parentId))
      .limit(1);
    if (!parent) return { ok: false, code: 404, error: "Organization not found" };
    if (parent.parentId !== null) {
      return { ok: false, code: 400, error: "A sub-organization cannot have sub-organizations of its own" };
    }
    if (await slugTaken(data.slug)) return { ok: false, code: 409, error: SLUG_TAKEN };

    const id = generateId("org");
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx.insert(organization).values({ id, ...data, parentOrganizationId: parentId, createdAt: now });
      if (creatorUserId) {
        await tx
          .insert(member)
          .values({ id: generateId("mem"), organizationId: id, userId: creatorUserId, role: "owner", createdAt: now });
      }
    });
    const created = await SubOrganizationService.get(parentId, id);
    return created ? { ok: true, value: created } : { ok: false, code: 404, error: "Organization not found" };
  },

  async update(
    parentId: string,
    childId: string,
    patch: { name?: string; slug?: string },
  ): Promise<ChildResult<ChildOrganization>> {
    if (!(await SubOrganizationService.get(parentId, childId))) {
      return { ok: false, code: 404, error: "Sub-organization not found" };
    }
    if (patch.slug && (await slugTaken(patch.slug, childId))) return { ok: false, code: 409, error: SLUG_TAKEN };
    if (patch.name !== undefined || patch.slug !== undefined) {
      await db.update(organization).set(patch).where(eq(organization.id, childId));
    }
    const updated = await SubOrganizationService.get(parentId, childId);
    return updated ? { ok: true, value: updated } : { ok: false, code: 404, error: "Sub-organization not found" };
  },

  /**
   * Schedule a child for deletion: the same grace period and purge as an
   * organization its owner deletes. Its videos stop playing at once.
   */
  async remove(parentId: string, childId: string): Promise<ChildOrganization | undefined> {
    const child = await SubOrganizationService.get(parentId, childId);
    if (!child) return undefined;
    await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, childId));
    await refreshOrganizationPlayback(childId);
    return child;
  },
};
