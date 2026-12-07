import { createContext } from "react";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import type { OrgRole } from "#app/lib/permissions";

export interface ActiveOrg {
  id: string;
  name: string;
  role: OrgRole;
  organizations: OrganizationSummary[];
}

export const ActiveOrgContext = createContext<ActiveOrg | null>(null);
