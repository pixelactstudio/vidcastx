/** Organization roles, lowest privilege first. Mirrors the API. */
export const ORG_ROLES = ["viewer", "member", "admin", "owner"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

function isOrgRole(value: string): value is OrgRole {
  return (ORG_ROLES as readonly string[]).includes(value);
}

/**
 * Better-Auth stores several roles as one comma-separated string; the
 * effective role is the most privileged one we recognise.
 */
export function parseOrgRole(raw: string): OrgRole | null {
  const roles = raw
    .split(",")
    .map((role) => role.trim())
    .filter((role) => isOrgRole(role));
  return roles.toSorted((a, b) => ORG_ROLES.indexOf(b) - ORG_ROLES.indexOf(a))[0] ?? null;
}

/**
 * Whether the role may run destructive operations (deleting, trashing,
 * credentials). The API enforces this; the UI only hides what would be refused.
 */
export function canManage(role: OrgRole): boolean {
  return role === "owner" || role === "admin";
}

/**
 * Whether the role may change anything: upload, edit its own videos,
 * organize folders. A viewer only watches and lists (MKT-16).
 */
export function canEdit(role: OrgRole): boolean {
  return role !== "viewer";
}

/** API keys and webhooks are credentials: owners and admins only, as on the API. */
export function canManageDeveloperTools(role: OrgRole): boolean {
  return canManage(role);
}

/** Whether the role may invite people, change roles and remove members. */
export function canManageMembers(role: OrgRole): boolean {
  return canManage(role);
}

/**
 * Whether `actor` may change the role of, or remove, another member. Owners
 * can manage everyone; admins cannot touch owners; nobody manages themselves
 * here (leaving an organization is a separate action).
 */
export function canModifyMember({
  actor,
  target,
  isSelf,
}: {
  actor: OrgRole;
  target: OrgRole;
  isSelf: boolean;
}): boolean {
  if (isSelf || !canManageMembers(actor)) return false;
  return actor === "owner" || target !== "owner";
}

/** The roles `actor` may hand out: never one above their own. */
export function assignableRoles(actor: OrgRole): OrgRole[] {
  const rank = ORG_ROLES.indexOf(actor);
  return canManageMembers(actor) ? ORG_ROLES.filter((role) => ORG_ROLES.indexOf(role) <= rank) : [];
}
