import type { OrgRole } from "#app/lib/permissions";

export const ROLE_LABELS: Record<OrgRole, string> = {
  viewer: "Viewer",
  member: "Member",
  admin: "Admin",
  owner: "Owner",
};

/** One line on what each role can do, shown where a role is chosen. */
export const ROLE_DESCRIPTIONS: Record<OrgRole, string> = {
  viewer: "Watches and lists videos and live streams; changes nothing.",
  member: "Sees the videos and live streams, uploads and edits videos, organizes folders.",
  admin: "Also deletes videos, manages captions, webhooks and API keys, and invites and removes people.",
  owner: "Also makes others owners and can delete the organization.",
};
