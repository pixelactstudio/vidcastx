import type { OrgRole } from "@server/auth/principal";
import type { SignedIn } from "@server/auth/session";
import { canManage, parseOrgRole, sessionStanding } from "@server/auth/principal";
import { auth } from "@server/auth/server";
import { isInstanceAdmin } from "@server/auth/session";

import { alias, and, eq, inArray, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization } from "@vidcastx/database/schema/auth-schema";

const parentOrganization = alias(organization, "parent_organization");

interface OrganizationEntry {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  role: OrgRole;
  viaParent: boolean;
  parent: { id: string; name: string } | null;
  suspended: boolean;
}

const ORG_COLUMNS = {
  id: organization.id,
  name: organization.name,
  slug: organization.slug,
  logo: organization.logo,
  suspendedAt: organization.suspendedAt,
  parentId: parentOrganization.id,
  parentName: parentOrganization.name,
};

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  suspendedAt: Date | null;
  parentId: string | null;
  parentName: string | null;
}

function entry(row: OrgRow, role: OrgRole, viaParent: boolean): OrganizationEntry {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    logo: row.logo,
    role,
    viaParent,
    parent: row.parentId && row.parentName ? { id: row.parentId, name: row.parentName } : null,
    suspended: row.suspendedAt !== null,
  };
}

/**
 * The organizations a person can open (MKT-21): the ones they belong to,
 * and the children of the ones they own or run, as admin. Deleted
 * organizations are left out; suspended ones are flagged.
 */
async function organizationsOf(userId: string): Promise<OrganizationEntry[]> {
  const own = await db
    .select({ ...ORG_COLUMNS, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .leftJoin(parentOrganization, eq(parentOrganization.id, organization.parentOrganizationId))
    .where(and(eq(member.userId, userId), isNull(organization.deletedAt)));

  const entries = new Map<string, OrganizationEntry>();
  for (const row of own) {
    const role = parseOrgRole(row.role);
    if (role) entries.set(row.id, entry(row, role, false));
  }

  const managed = [...entries.values()]
    .filter((org) => canManage(org.role) && org.parent === null)
    .map((org) => org.id);
  if (managed.length === 0) return [...entries.values()];

  const children = await db
    .select(ORG_COLUMNS)
    .from(organization)
    .innerJoin(parentOrganization, eq(parentOrganization.id, organization.parentOrganizationId))
    .where(and(inArray(organization.parentOrganizationId, managed), isNull(organization.deletedAt)));
  for (const child of children) {
    const current = entries.get(child.id);
    if (!current || !canManage(current.role)) entries.set(child.id, entry(child, "admin", true));
  }
  return [...entries.values()].toSorted((a, b) => a.name.localeCompare(b.name));
}

export const MeService = {
  /** Who is signed in, the active organization and the role they hold in it, and where else they can go. */
  async describe(signedIn: SignedIn) {
    const organizations = await organizationsOf(signedIn.user.id);
    const user = { ...signedIn.user, instanceAdmin: isInstanceAdmin(signedIn.user) };
    const orgId = signedIn.activeOrganizationId;
    if (!orgId) return { user, organization: null, blocked: "no_active_org" as const, organizations };

    const standing = await sessionStanding(signedIn.user.id, orgId);
    const listed = organizations.find((org) => org.id === orgId);
    if (!standing.ok) {
      const blocked = standing.reason === "unauthenticated" ? ("not_a_member" as const) : standing.reason;
      return { user, organization: null, blocked, organizations };
    }
    const { principal } = standing;
    const organization = listed
      ? { ...listed, role: principal.role, viaParent: principal.viaParent, folderLimited: principal.folderIds !== null }
      : null;
    return { user, organization, blocked: organization ? null : ("not_a_member" as const), organizations };
  },

  /**
   * Make `organizationId` the session's active organization. Unlike Better
   * Auth's own switch, this also opens a child organization the person runs
   * through its parent. An organization that requires two-factor sign-in
   * still opens, so the app can say why it is blocked.
   */
  async setActive(signedIn: SignedIn, organizationId: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const standing = await sessionStanding(signedIn.user.id, organizationId);
    if (!standing.ok && standing.reason !== "two_factor_required") {
      return { ok: false, error: "You cannot open this organization" };
    }
    const context = await auth.$context;
    await context.internalAdapter.updateSession(signedIn.sessionToken, { activeOrganizationId: organizationId });
    return { ok: true };
  },
};
