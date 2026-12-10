import { alias, and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";

import type { ApiKeyScope } from "./scopes";
import { authenticateApiKey, readApiKey } from "./api-key";
import { grantedFolderScope } from "./folder-scope";
import { scopeCovers, scopeForRequest } from "./scopes";
import { auth } from "./server";

/** Organization roles, lowest privilege first. */
export const ORG_ROLES = ["viewer", "member", "admin", "owner"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

/**
 * The request header a parent organization's API key names one of its
 * sub-organizations with, to act in it (MKT-21).
 */
export const ORGANIZATION_HEADER = "vidcastx-organization";

/**
 * Who is calling /v1 and on behalf of which organization. Every v1 route
 * authorizes against this — never against the raw session — so new
 * credential types only need a new strategy below.
 */
export interface Principal {
  /** The signed-in user, or null when an API key makes the call. */
  userId: string | null;
  orgId: string;
  role: OrgRole;
  /** The API key making the call, or null for a browser session. */
  apiKeyId: string | null;
  /**
   * The folders a member or viewer is limited to (with the folders inside
   * them), or null for the whole library (MKT-16).
   */
  folderIds: string[] | null;
  /** True when the access comes from being an owner or admin of the parent organization (MKT-21). */
  viaParent: boolean;
  /** What the API key may do (API-03); null for a browser session, which its role alone limits. */
  scopes: readonly ApiKeyScope[] | null;
}

export type PrincipalRefusal =
  | "unauthenticated"
  | "no_active_org"
  | "not_a_member"
  | "org_deleted"
  | "org_suspended"
  | "two_factor_required";

export type PrincipalResult = { ok: true; principal: Principal } | { ok: false; reason: PrincipalRefusal };

/** Roles allowed to run destructive operations (deletes, credentials). */
export function canManage(role: OrgRole): boolean {
  return role === "owner" || role === "admin";
}

/** Roles allowed to change anything at all: everyone but a viewer. */
export function canEdit(role: OrgRole): boolean {
  return role !== "viewer";
}

/**
 * Whether the caller may change a video (its metadata, visibility, folder):
 * owners, admins and API keys any video, a member only the videos they
 * uploaded, a viewer none.
 */
export function canEditVideo(principal: Pick<Principal, "role" | "userId">, video: { uploaderId: string | null }) {
  if (canManage(principal.role)) return true;
  return canEdit(principal.role) && principal.userId !== null && video.uploaderId === principal.userId;
}

/** The refusal when `canEditVideo` says no. */
export const EDIT_VIDEO_FORBIDDEN =
  "Members can change only the videos they uploaded; this needs an owner or admin role";

/** The refusal of any change by a viewer. */
export const VIEWER_FORBIDDEN = "Viewers can watch and list videos but not change anything";

function isOrgRole(value: string): value is OrgRole {
  return (ORG_ROLES as readonly string[]).includes(value);
}

/**
 * Better-Auth stores multiple roles as a comma-separated string; the
 * effective role is the most privileged one we recognise.
 */
export function parseOrgRole(raw: string): OrgRole | null {
  const roles = raw
    .split(",")
    .map((r) => r.trim())
    .filter((r) => isOrgRole(r));
  return roles.toSorted((a, b) => ORG_ROLES.indexOf(b) - ORG_ROLES.indexOf(a))[0] ?? null;
}

/** Whether a ban recorded on an account is in force at `now`. */
export function isBanned(row: { banned: boolean | null; banExpires: Date | null }, now = new Date()): boolean {
  return row.banned === true && (row.banExpires === null || row.banExpires > now);
}

/**
 * True while the account exists, is not scheduled for deletion and is not
 * banned. Read from Postgres: the session cache (Redis) can outlive both.
 */
export async function isUserActive(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ deletedAt: user.deletedAt, banned: user.banned, banExpires: user.banExpires })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row !== undefined && row.deletedAt === null && !isBanned(row);
}

const parentOrganization = alias(organization, "parent_organization");
const parentMember = alias(member, "parent_member");

/** The role a member of the parent organization holds in its children: owners and admins act as admins. */
function inheritedRole(parentRole: string | null): OrgRole | null {
  const role = parentRole === null ? null : parseOrgRole(parentRole);
  return role !== null && canManage(role) ? "admin" : null;
}

/** The organization's own standing, shared by both strategies. */
function organizationRefusal(row: { orgFound: string | null; orgDeletedAt: Date | null; orgSuspendedAt: Date | null }) {
  if (row.orgFound === null || row.orgDeletedAt !== null) return "org_deleted" as const;
  if (row.orgSuspendedAt !== null) return "org_suspended" as const;
  return null;
}

/**
 * Whether `userId` may act in `orgId`, and with which role: the account,
 * the organization, the membership (or an owner or admin role in the
 * parent organization), the two-factor requirement and the folders the
 * person is limited to. Read from Postgres: the session cache (Redis) can
 * outlive a deletion, a ban or a suspension.
 */
export async function sessionStanding(userId: string, orgId: string): Promise<PrincipalResult> {
  const [row] = await db
    .select({
      userDeletedAt: user.deletedAt,
      banned: user.banned,
      banExpires: user.banExpires,
      twoFactorEnabled: user.twoFactorEnabled,
      orgFound: organization.id,
      orgDeletedAt: organization.deletedAt,
      orgSuspendedAt: organization.suspendedAt,
      role: member.role,
      folderRestricted: member.folderRestricted,
      parentRole: parentMember.role,
      parentDeletedAt: parentOrganization.deletedAt,
      requireTwoFactor: organizationSettings.requireTwoFactor,
    })
    .from(user)
    .leftJoin(organization, eq(organization.id, orgId))
    .leftJoin(member, and(eq(member.userId, user.id), eq(member.organizationId, orgId)))
    .leftJoin(parentOrganization, eq(parentOrganization.id, organization.parentOrganizationId))
    .leftJoin(
      parentMember,
      and(eq(parentMember.userId, user.id), eq(parentMember.organizationId, parentOrganization.id)),
    )
    .leftJoin(organizationSettings, eq(organizationSettings.orgId, orgId))
    .where(eq(user.id, userId))
    .limit(1);

  if (!row || row.userDeletedAt !== null || isBanned(row)) return { ok: false, reason: "unauthenticated" };
  const orgRefusal = organizationRefusal(row);
  if (orgRefusal) return { ok: false, reason: orgRefusal };

  const ownRole = row.role === null ? null : parseOrgRole(row.role);
  const parentRole = row.parentDeletedAt === null ? inheritedRole(row.parentRole) : null;
  // A parent owner or admin who is also a member of the child keeps the higher of the two roles.
  const viaParent =
    parentRole !== null && (ownRole === null || ORG_ROLES.indexOf(parentRole) > ORG_ROLES.indexOf(ownRole));
  const role = viaParent ? parentRole : ownRole;
  if (!role) return { ok: false, reason: "not_a_member" };
  if (row.requireTwoFactor === true && row.twoFactorEnabled !== true)
    return { ok: false, reason: "two_factor_required" };

  const limited = !canManage(role) && row.folderRestricted === true;
  const folderIds = limited ? await grantedFolderScope(userId, orgId) : null;
  return { ok: true, principal: { userId, orgId, role, apiKeyId: null, folderIds, viaParent, scopes: null } };
}

/** Strategy: a Better-Auth browser session (cookie) with an active org. */
async function fromSession(headers: Headers): Promise<PrincipalResult | null> {
  const session = await auth.api.getSession({ headers });
  if (!session) return null;

  const orgId = session.session.activeOrganizationId;
  if (!orgId) {
    return (await isUserActive(session.user.id))
      ? { ok: false, reason: "no_active_org" }
      : { ok: false, reason: "unauthenticated" };
  }
  return sessionStanding(session.user.id, orgId);
}

/** The role an API key carries: an admin's, narrowed by the key's scopes. */
export const API_KEY_ROLE: OrgRole = "admin";

/**
 * Where an API key acts: its own organization, or one of that
 * organization's sub-organizations named in `Vidcastx-Organization`.
 */
async function apiKeyStanding(keyOrgId: string, requestedOrgId: string | null) {
  const orgId = requestedOrgId ?? keyOrgId;
  const [row] = await db
    .select({
      orgFound: organization.id,
      orgDeletedAt: organization.deletedAt,
      orgSuspendedAt: organization.suspendedAt,
      parentId: organization.parentOrganizationId,
      parentDeletedAt: parentOrganization.deletedAt,
      parentSuspendedAt: parentOrganization.suspendedAt,
    })
    .from(organization)
    .leftJoin(parentOrganization, eq(parentOrganization.id, organization.parentOrganizationId))
    .where(eq(organization.id, orgId))
    .limit(1);
  if (!row) return { ok: false as const, reason: "org_deleted" as const };
  const refusal = organizationRefusal(row);
  if (refusal) return { ok: false as const, reason: refusal };
  if (orgId === keyOrgId) return { ok: true as const, orgId, viaParent: false };
  // Another organization: only a live child of the key's organization.
  if (row.parentId !== keyOrgId) return { ok: false as const, reason: "not_a_member" as const };
  if (row.parentDeletedAt !== null) return { ok: false as const, reason: "org_deleted" as const };
  if (row.parentSuspendedAt !== null) return { ok: false as const, reason: "org_suspended" as const };
  return { ok: true as const, orgId, viaParent: true };
}

/**
 * Whether `principal` holds `scope`. A session always does (its role decides);
 * an API key when its scopes cover it.
 */
export function hasScope(principal: Pick<Principal, "scopes">, scope: ApiKeyScope): boolean {
  return principal.scopes === null || scopeCovers(principal.scopes, scope);
}

/** The scope an API key lacks for `method` on `pathname`, or null when it may go ahead. */
export function missingScope(principal: Pick<Principal, "scopes">, method: string, pathname: string) {
  const needed = scopeForRequest(method, pathname);
  return hasScope(principal, needed) ? null : needed;
}

/**
 * Strategy: `Authorization: Bearer vcx_…`. An API key acts for its
 * organization with the admin role, limited to its scopes (or, with
 * `Vidcastx-Organization`, for one of its sub-organizations); it cannot
 * manage API keys (see `requireSession`). Expired keys do not authenticate.
 */
async function fromApiKey(headers: Headers): Promise<PrincipalResult | null> {
  const secret = readApiKey(headers);
  if (!secret) return null;

  const key = await authenticateApiKey(secret);
  if (!key) return { ok: false, reason: "unauthenticated" };
  const requested = headers.get(ORGANIZATION_HEADER)?.trim() ?? "";
  const standing = await apiKeyStanding(key.orgId, requested === "" ? null : requested);
  if (!standing.ok) return { ok: false, reason: standing.reason };

  return {
    ok: true,
    principal: {
      userId: null,
      orgId: standing.orgId,
      role: API_KEY_ROLE,
      apiKeyId: key.id,
      folderIds: null,
      viaParent: standing.viaParent,
      scopes: key.scopes,
    },
  };
}

/**
 * Credential strategies, tried in order. The first one that recognises the
 * request decides the outcome; `null` means "not my kind of credential".
 */
const strategies: ((headers: Headers) => Promise<PrincipalResult | null>)[] = [fromApiKey, fromSession];

export async function resolvePrincipal(headers: Headers): Promise<PrincipalResult> {
  for (const strategy of strategies) {
    const result = await strategy(headers);
    if (result) return result;
  }
  return { ok: false, reason: "unauthenticated" };
}
