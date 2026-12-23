import type { Principal } from "@server/auth/principal";
import { likePattern } from "@server/ai/search";
import { canManage } from "@server/auth/principal";

import { and, asc, desc, eq, ilike, or, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, user } from "@vidcastx/database/schema/auth-schema";

import { folderGrants } from "../folder-access/service";

interface MemberListOptions {
  q?: string | undefined;
  role?: "owner" | "admin" | "member" | "viewer" | undefined;
  sort: "role" | "name" | "joined";
  page: number;
  limit: number;
}

const ROLE_RANK = sql`CASE ${member.role} WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'member' THEN 2 ELSE 3 END`;

function orderOf(sort: MemberListOptions["sort"]) {
  const byName = [asc(sql`lower(${user.name})`), asc(member.id)];
  if (sort === "joined") return [desc(member.createdAt), desc(member.id)];
  return sort === "role" ? [asc(ROLE_RANK), ...byName] : byName;
}

/** One page of the organization's people. Sign-in security and folder limits are for owners and admins. */
export async function listMembers(principal: Pick<Principal, "orgId" | "role">, options: MemberListOptions) {
  const { orgId } = principal;
  const pattern = options.q === undefined ? undefined : likePattern(options.q);
  const inOrganization = eq(member.organizationId, orgId);
  const matching = and(
    inOrganization,
    options.role ? eq(member.role, options.role) : undefined,
    pattern ? or(ilike(user.name, pattern), ilike(user.email, pattern)) : undefined,
  );
  const [rows, [matched], organizationTotal] = await Promise.all([
    db
      .select({
        id: member.id,
        userId: member.userId,
        name: user.name,
        email: user.email,
        image: user.image,
        role: member.role,
        joinedAt: member.createdAt,
        twoFactorEnabled: user.twoFactorEnabled,
        folderRestricted: member.folderRestricted,
      })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(matching)
      .orderBy(...orderOf(options.sort))
      .limit(options.limit)
      .offset((options.page - 1) * options.limit),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(matching),
    db.$count(member, inOrganization),
  ]);

  const manages = canManage(principal.role);
  const limited = manages ? rows.filter((row) => row.folderRestricted).map((row) => row.userId) : [];
  const grants = await folderGrants(orgId, limited);
  return {
    page: options.page,
    limit: options.limit,
    total: matched?.count ?? 0,
    organizationTotal,
    members: rows.map((row) => ({
      ...row,
      twoFactorEnabled: manages ? row.twoFactorEnabled === true : null,
      folderRestricted: manages ? row.folderRestricted : null,
      folders: grants.filter((grant) => grant.userId === row.userId).map(({ id, name }) => ({ id, name })),
    })),
  };
}
