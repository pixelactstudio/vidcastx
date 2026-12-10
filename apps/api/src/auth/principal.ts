import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";

import type { ApiKeyScope } from "./scopes";
import { authenticateApiKey, readApiKey } from "./api-key";
import { scopeCovers, scopeForRequest } from "./scopes";
import { auth } from "./server";

/** Organization roles, lowest privilege first. */
export const ORG_ROLES = ["member", "admin", "owner"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

/**
 * Who is calling /v1 and on behalf of which organization. Every v1 route
 * authorizes against this — never against the raw session — so new
 * credential types (API keys in Phase 2) only need a new strategy below.
 */
export interface Principal {
  /** The signed-in user, or null when an API key makes the call. */
  userId: string | null;
  orgId: string;
  role: OrgRole;
  /** The API key making the call, or null for a browser session. */
  apiKeyId: string | null;
  /** What the API key may do (API-03); null for a browser session, which its role alone limits. */
  scopes: readonly ApiKeyScope[] | null;
}

export type PrincipalResult =
  | { ok: true; principal: Principal }
  | { ok: false; reason: "unauthenticated" | "no_active_org" | "not_a_member" | "org_deleted" };

/** Roles allowed to run destructive operations (deletes, credentials). */
export function canManage(role: OrgRole): boolean {
  return role === "owner" || role === "admin";
}

/**
 * Whether the caller may change a video (its metadata, visibility, folder):
 * owners, admins and API keys any video, a member only the videos they uploaded.
 */
export function canEditVideo(principal: Pick<Principal, "role" | "userId">, video: { uploaderId: string | null }) {
  return canManage(principal.role) || (principal.userId !== null && video.uploaderId === principal.userId);
}

/** The refusal when `canEditVideo` says no. */
export const EDIT_VIDEO_FORBIDDEN =
  "Members can change only the videos they uploaded; this needs an owner or admin role";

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

/**
 * True while the account exists and is not scheduled for deletion. Read from
 * Postgres: the session cache (Redis) can outlive a deletion request.
 */
async function isUserActive(userId: string): Promise<boolean> {
  const [row] = await db.select({ deletedAt: user.deletedAt }).from(user).where(eq(user.id, userId)).limit(1);
  return row !== undefined && row.deletedAt === null;
}

/** True while the organization exists and is not in its soft-delete grace period. */
async function isOrgActive(orgId: string): Promise<boolean> {
  const [row] = await db
    .select({ deletedAt: organization.deletedAt })
    .from(organization)
    .where(eq(organization.id, orgId))
    .limit(1);
  return row !== undefined && row.deletedAt === null;
}

/**
 * Whether `userId` may act in `orgId`, and with which role, in one round
 * trip: the account, the organization and the membership, all read from
 * Postgres because the session cache (Redis) can outlive a deletion.
 */
export async function sessionStanding(userId: string, orgId: string): Promise<PrincipalResult> {
  const [row] = await db
    .select({
      userDeletedAt: user.deletedAt,
      orgFound: organization.id,
      orgDeletedAt: organization.deletedAt,
      role: member.role,
    })
    .from(user)
    .leftJoin(organization, eq(organization.id, orgId))
    .leftJoin(member, and(eq(member.userId, user.id), eq(member.organizationId, orgId)))
    .where(eq(user.id, userId))
    .limit(1);

  if (!row || row.userDeletedAt !== null) return { ok: false, reason: "unauthenticated" };
  if (row.orgFound === null || row.orgDeletedAt !== null) return { ok: false, reason: "org_deleted" };
  const role = row.role === null ? null : parseOrgRole(row.role);
  if (!role) return { ok: false, reason: "not_a_member" };
  return { ok: true, principal: { userId, orgId, role, apiKeyId: null, scopes: null } };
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
 * organization with the admin role, limited to its scopes; it cannot manage
 * API keys (see `requireSession`). Expired keys do not authenticate.
 */
async function fromApiKey(headers: Headers): Promise<PrincipalResult | null> {
  const secret = readApiKey(headers);
  if (!secret) return null;

  const key = await authenticateApiKey(secret);
  if (!key) return { ok: false, reason: "unauthenticated" };
  if (!(await isOrgActive(key.orgId))) return { ok: false, reason: "org_deleted" };

  return {
    ok: true,
    principal: { userId: null, orgId: key.orgId, role: API_KEY_ROLE, apiKeyId: key.id, scopes: key.scopes },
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
