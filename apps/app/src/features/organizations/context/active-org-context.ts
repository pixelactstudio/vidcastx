import { createContext } from "react";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import type { OrgRole } from "#app/lib/permissions";

export interface ActiveOrg {
  id: string;
  name: string;
  role: OrgRole;
  organizations: OrganizationSummary[];
  /** The role comes from an owner or admin role in the parent organization (MKT-21). */
  viaParent: boolean;
  /** Limited to some folders of the library (MKT-16). */
  folderLimited: boolean;
  /** Named by the server's INSTANCE_ADMIN_EMAILS (DATA-20). */
  instanceAdmin: boolean;
}

export const ActiveOrgContext = createContext<ActiveOrg | null>(null);
