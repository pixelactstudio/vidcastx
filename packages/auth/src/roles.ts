import { adminAc, defaultAc, memberAc, ownerAc } from "better-auth/plugins/organization/access";

/**
 * Organization roles, lowest privilege first. A viewer watches and lists
 * what the organization has and changes nothing; a member also uploads and
 * edits; an admin also deletes, manages members and credentials; an owner
 * also hands out ownership and deletes the organization.
 */
export const ORGANIZATION_ROLES = ["viewer", "member", "admin", "owner"] as const;
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];

/** A viewer may do nothing in Better Auth's organization routes, like a member, but read roles. */
const viewerAc = defaultAc.newRole({
  organization: [],
  member: [],
  invitation: [],
  team: [],
  ac: ["read"],
});

/**
 * The roles Better Auth's organization plugin accepts on invitations and role changes. No `ac`:
 * the plugin reads it only for dynamic access control, which is off, and its typed statements
 * do not fit the option's generic `AccessControl`.
 */
export const organizationAccess = {
  roles: { owner: ownerAc, admin: adminAc, member: memberAc, viewer: viewerAc },
};
