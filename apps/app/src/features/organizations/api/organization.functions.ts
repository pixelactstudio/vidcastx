import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { OrgRole } from "#app/lib/permissions";
import { authApiGet } from "#app/lib/auth-fetch.server";
import { ORG_ROLES } from "#app/lib/permissions";

const OrganizationEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  role: z.enum(ORG_ROLES),
  viaParent: z.boolean(),
  parent: z.object({ id: z.string(), name: z.string() }).nullable(),
  suspended: z.boolean(),
});

const MeSchema = z.object({
  user: z.object({ twoFactorEnabled: z.boolean(), instanceAdmin: z.boolean() }),
  organization: z.object({ id: z.string(), role: z.enum(ORG_ROLES), folderLimited: z.boolean() }).nullable(),
  blocked: z
    .enum(["no_active_org", "not_a_member", "org_deleted", "org_suspended", "two_factor_required"])
    .nullable(),
  organizations: z.array(OrganizationEntrySchema),
});

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  role: OrgRole;
  /** Opened through an owner or admin role in its parent organization. */
  viaParent: boolean;
  parentName: string | null;
  suspended: boolean;
}

/** Why the active organization cannot be used right now, or null. */
export type OrganizationBlock = z.infer<typeof MeSchema>["blocked"];

export interface OrganizationContext {
  /** Every organization the user can open: their own, and the children of those they run. */
  organizations: OrganizationSummary[];
  /** The user's role in the active organization; null when it cannot be used (`blocked`). */
  role: OrgRole | null;
  blocked: OrganizationBlock;
  /** Limited to some folders of the library (MKT-16). */
  folderLimited: boolean;
  /** Named by the server's INSTANCE_ADMIN_EMAILS: may open /admin. */
  instanceAdmin: boolean;
  twoFactorEnabled: boolean;
}

const SIGNED_OUT: OrganizationContext = {
  organizations: [],
  role: null,
  blocked: "no_active_org",
  folderLimited: false,
  instanceAdmin: false,
  twoFactorEnabled: false,
};

async function fetchContext(): Promise<OrganizationContext> {
  const me = await authApiGet("/api/v1/me", MeSchema);
  if (!me) return SIGNED_OUT;
  return {
    organizations: me.organizations.map(({ parent, ...organization }) => ({
      ...organization,
      parentName: parent?.name ?? null,
    })),
    role: me.organization?.role ?? null,
    blocked: me.blocked,
    folderLimited: me.organization?.folderLimited ?? false,
    instanceAdmin: me.user.instanceAdmin,
    twoFactorEnabled: me.user.twoFactorEnabled,
  };
}

/** Every organization the signed-in user can open. */
export const listOrganizations = createServerFn({ method: "GET" }).handler(
  async (): Promise<OrganizationSummary[]> => (await fetchContext()).organizations,
);

/** The organizations, the caller's role in the active one, and why it may be blocked (`GET /v1/me`). */
export const getOrganizationContext = createServerFn({ method: "GET" }).handler(
  (): Promise<OrganizationContext> => fetchContext(),
);
