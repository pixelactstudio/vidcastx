import type { ReactNode } from "react";

import type { ActiveOrg } from "#app/features/organizations/context/active-org-context";
import { ActiveOrgContext } from "#app/features/organizations/context/active-org-context";

export function ActiveOrgProvider({ value, children }: { value: ActiveOrg; children: ReactNode }) {
  return <ActiveOrgContext value={value}>{children}</ActiveOrgContext>;
}
