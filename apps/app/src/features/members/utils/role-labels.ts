import type { OrgRole } from "#app/lib/permissions";

export const ROLE_LABELS: Record<OrgRole, string> = {
  viewer: "Viewer",
  member: "Member",
  admin: "Admin",
  owner: "Owner",
};

/** "Maya is now an admin". */
export const ROLE_PHRASES: Record<OrgRole, string> = {
  viewer: "a viewer",
  member: "a member",
  admin: "an admin",
  owner: "an owner",
};

/** One line on what each role can do, shown where a role is chosen. */
export const ROLE_DESCRIPTIONS: Record<OrgRole, string> = {
  viewer: "Watches videos and live streams. Changes nothing.",
  member: "Uploads and edits videos, organizes folders.",
  admin: "Also deletes videos and manages people, keys and settings.",
  owner: "Also makes owners and can delete the organization.",
};
