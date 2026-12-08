import type { OrgRole } from "#app/lib/permissions";

export const ROLE_LABELS: Record<OrgRole, string> = {
  member: "Member",
  admin: "Admin",
  owner: "Owner",
};
