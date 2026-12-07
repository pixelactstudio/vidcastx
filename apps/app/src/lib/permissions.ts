/** Organization roles, lowest privilege first. Mirrors the API. */
export const ORG_ROLES = ["member", "admin", "owner"] as const;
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
