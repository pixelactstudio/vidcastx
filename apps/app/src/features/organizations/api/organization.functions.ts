import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { OrgRole } from "#app/lib/permissions";
import { authApiGet } from "#app/lib/auth-fetch.server";
import { parseOrgRole } from "#app/lib/permissions";

const OrganizationListSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    logo: z.string().nullish(),
    deletedAt: z.string().nullish(),
  }),
);

const ActiveMemberSchema = z.object({ role: z.string() });

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
}

async function fetchOrganizations(): Promise<OrganizationSummary[]> {
  const organizations = (await authApiGet("/api/auth/organization/list", OrganizationListSchema)) ?? [];
  return organizations
    .filter((organization) => !organization.deletedAt)
    .map(({ id, name, slug }) => ({ id, name, slug }));
}

/** Every live organization the signed-in user belongs to. */
export const listOrganizations = createServerFn({ method: "GET" }).handler((): Promise<OrganizationSummary[]> => {
  return fetchOrganizations();
});

export interface OrganizationContext {
  organizations: OrganizationSummary[];
  /** The user's role in the active organization. */
  role: OrgRole;
}

/** The organization list plus the caller's role in the active organization. */
export const getOrganizationContext = createServerFn({ method: "GET" }).handler(
  async (): Promise<OrganizationContext> => {
    const [organizations, member] = await Promise.all([
      fetchOrganizations(),
      authApiGet("/api/auth/organization/get-active-member", ActiveMemberSchema),
    ]);
    return { organizations, role: (member && parseOrgRole(member.role)) ?? "member" };
  },
);
